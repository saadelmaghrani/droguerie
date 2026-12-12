// Brouillon IA d'un NOUVEAU produit (page « Nouveau produit », bouton « Générer avec l'IA »).
// Sans authentification : appelé par draft-actions.ts, qui vérifie l'admin AVANT.
//
// 1. createProductDraft — tout ce qui est indépendant tourne EN PARALLÈLE (docs/ai.md › Vitesse) :
//      - nom + description (petit modèle OpenAI « vision », ≈ 0,001 $) : lancé DÈS RÉCEPTION, sur une copie 800 px
//        lue en mémoire, sans attendre l'enregistrement de la photo (c'est l'étape la plus longue sans photos IA) ;
//      - enregistrement de la photo ; photos IA demandées (1 ou 2) → aussi détourage local (fond blanc, produit
//        intact, gratuit) et 1 ou 2 photos redessinées par OpenAI (≈ 0,05 $ chacune, 25 s environ), lancées dès que
//        le NOM proposé par le texte est connu (≈ 3 s : il dit à l'IA image ce qu'est le produit, ex. un lot d'agrafes) ;
//      - « Aucune » photo IA → PAS de détourage : la photo envoyée est gardée telle quelle (arrière-plan d'origine) et
//        devient la photo principale. Un décor reste possible ensuite avec « Créer un montage » (montage gratuit).
//    Les montages gratuits « produit d'origine » (studio, table) ne sont plus ici : section Photos de la fiche
//    (src/server/products/montage.ts).
//    Chaque partie peut échouer seule : les autres restent utilisables.
//    Plafond mensuel du site vérifié AVANT tout appel payant (budget.ts).
// 2. attachDraftToProduct : après « Créer le produit », SEULES les photos choisies par l'admin
//    sont rattachées, DANS SON ORDRE (la 1re = principale) ; les autres fichiers sont supprimés.
// 3. Brouillon abandonné (page fermée) : tout est supprimé après 24 h.
import "server-only";

import { prisma } from "@/lib/prisma";
import { deleteImageFiles, processImage, readReferenceImage, type ProcessedImage } from "@/server/media/images";
import { localStorage } from "@/server/media/storage";
import type { AiGenerationType } from "@/generated/prisma/client";
import { isMultiPack } from "@/lib/multi-pack";
import { DEFAULT_SCENE_BACKGROUND, type ExtraCount, type SceneBackground } from "@/lib/ai-costs";
import { aiWebSearchEnabled, currentKeyHint } from "./client";
import { ACCOUNT_ACTION_KINDS, AiError, classifyOpenAiError, KEY_ERROR_KINDS, logAiError } from "./errors";
import { generateProductText } from "./product-text";
import { recentCorrections } from "./category-corrections";
import { estimateCostUsd, WEB_SEARCH_CALL_USD, withCategoryExamples, type CategorySuggestion, type ProductTextHints } from "./product-text-prompt";
import { budgetError, plannedCostUsd } from "./budget";
import { estimateImageCostUsd, sceneFromOpenAi } from "./scenes-openai";
import { composeWhite, cutoutProduct } from "./studio-cutout";
import { composePackWithContents, generateContentsSample } from "./contents-sample";
import type { ContentsSample, WebSource } from "./product-text-prompt";
import { aiSceneLabel, normalizeOrder, secondViewFor, UPLOAD_ITEM, type DraftChoice, type DraftSlot, type ExtraSlot } from "./draft-order";
import { rotateImage } from "@/server/products/images-service";
import { createProductBanner, removeProductBanners, type ProductBanner } from "@/server/media/product-banner";

export { EXTRA_SLOTS, type DraftChoice, type DraftSlot, type ExtraSlot } from "./draft-order";

export type DraftImage = {
  key: string;
  width: number;
  height: number;
  /** « contents » : photo HYBRIDE — emballage d'origine (non redessiné) + échantillon du contenu généré par l'IA. */
  composite?: "contents";
};
export type DraftPart<T> = { ok: true; value: T } | { ok: false; message: string; accountAction: boolean };
export type DraftText = { name: string; description: string; category: CategorySuggestion | null; contents?: ContentsSample | null; sources?: WebSource[] };
/** Photo supplémentaire générée par l'IA (redessinée). */
export type DraftExtra = { slot: ExtraSlot; label: string; part: DraftPart<DraftImage> };
export type DraftResult =
  | {
      ok: true;
      draftId: string;
      original: DraftImage;
      /** Fond blanc (détourage) ; null : non préparé (« Aucune » photo IA → photo d'origine telle quelle). */
      studio: DraftPart<DraftImage> | null;
      extras: DraftExtra[];
      text: DraftPart<DraftText>;
      /** Bannière animée (GIF, sinon WebP fixe) : photo fond blanc / d'origine ↔ photo IA ; null sans photo IA. */
      banner?: ProductBanner | null;
    }
  | { ok: false; message: string };

const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

type PartOutcome = { value: unknown; output: object; model: string; inputTokens?: number; outputTokens?: number; costUsd: number };

/** Exécute une partie, l'enregistre dans ai_generations (PENDING ou FAILED) et la traduit pour l'interface. */
async function runPart<T>(
  /** inputImageKey : connue une fois la photo enregistrée (le texte peut être lancé avant). */
  ctx: { draftId: string; adminUserId: string; inputImageKey: string | null },
  type: AiGenerationType,
  provider: "local" | "openai",
  fallbackModel: string,
  task: () => Promise<PartOutcome & { value: T }>,
): Promise<DraftPart<T>> {
  const started = Date.now();
  try {
    const result = await task();
    await prisma.aiGeneration.create({
      data: {
        type,
        status: "PENDING",
        draftId: ctx.draftId,
        adminUserId: ctx.adminUserId,
        inputImageKey: ctx.inputImageKey,
        output: result.output,
        provider,
        model: result.model,
        inputTokens: result.inputTokens ?? null,
        outputTokens: result.outputTokens ?? null,
        imagesCount: type === "TEXT" ? 0 : 1,
        estimatedCostUsd: result.costUsd,
        durationMs: Date.now() - started,
      },
    });
    return { ok: true, value: result.value };
  } catch (error) {
    const aiError = classifyOpenAiError(error);
    const failedKeyHint = KEY_ERROR_KINDS.includes(aiError.kind) ? await currentKeyHint() : null;
    // Détail technique : journal du serveur uniquement. L'admin ne voit que aiError.message (langage simple).
    logAiError(`Brouillon ${ctx.draftId} (${type})`, aiError, failedKeyHint);
    if (aiError.kind !== "not_configured") {
      await prisma.aiGeneration.create({
        data: {
          type,
          status: "FAILED",
          draftId: ctx.draftId,
          adminUserId: ctx.adminUserId,
          inputImageKey: ctx.inputImageKey,
          provider,
          model: fallbackModel,
          durationMs: Date.now() - started,
          // « [clé sk-…abcd] » : permet de savoir plus tard si l'erreur concernait la clé ACTUELLE (jamais la clé entière).
          errorMessage: `${aiError.kind}: ${KEY_ERROR_KINDS.includes(aiError.kind) ? `[clé ${failedKeyHint ?? "absente"}] ` : ""}${aiError.detail ?? ""}`.slice(0, 500),
        },
      });
    }
    return { ok: false, message: aiError.message, accountAction: ACCOUNT_ACTION_KINDS.includes(aiError.kind) };
  }
}

async function storePng(png: Buffer, draftId: string, name: string): Promise<ProcessedImage> {
  const processed = await processImage(new File([new Uint8Array(png)], name, { type: "image/png" }), "product", draftId);
  if (!processed.ok) throw new AiError("bad_response", processed.error);
  return processed.image;
}

const toDraftImage = (i: ProcessedImage): DraftImage => ({ key: i.key, width: i.width, height: i.height });

/** Photo de référence déjà lue en mémoire (readReferenceImage) : jamais enregistrée sur le disque. */
export type ReferencePhoto = { png: Buffer; webp: Buffer };

/**
 * Catégories (toutes, y compris masquées) avec, pour chacune, le nombre de produits et quelques exemples
 * (publiés d'abord, puis les plus récents) : l'IA range le nouveau produit comme le magasin range les siens.
 */
async function categoriesWithExamples() {
  const [categories, products] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, slug: true } }),
    prisma.product.findMany({ orderBy: { updatedAt: "desc" }, select: { name: true, categoryId: true, status: true }, take: 2000 }),
  ]);
  // Produits publiés d'abord (les plus représentatifs du catalogue), puis les autres ; récents en tête (tri stable).
  const ranked = [...products].sort((a, b) => Number(b.status === "PUBLISHED") - Number(a.status === "PUBLISHED"));
  return withCategoryExamples(categories, ranked);
}

export async function createProductDraft(
  file: File,
  /** Autres photos du même produit (dos, étiquette, détail) : lues par l'IA, jamais publiées. */
  references: readonly ReferencePhoto[],
  hints: ProductTextHints,
  adminUserId: string,
  /** extraCount : 0 à 2 photos supplémentaires générées par l'IA (payantes). */
  options: { extraCount: ExtraCount; sceneBackground?: SceneBackground },
): Promise<DraftResult> {
  // Brouillons abandonnés (> 24 h) : nettoyés en arrière-plan, sans retarder cette génération.
  void cleanupStaleDrafts().catch((error) => console.error("[IA] nettoyage des brouillons abandonnés impossible :", error));
  const started = Date.now();
  const elapsed = () => ((Date.now() - started) / 1000).toFixed(1);
  const timings: string[] = [];
  const timed = <T,>(label: string, promise: Promise<T>) => promise.finally(() => timings.push(`${label} ${elapsed()} s`));

  const draftId = crypto.randomUUID();
  const ctx = { draftId, adminUserId, inputImageKey: null as string | null };
  // Enregistrement de la photo (4 tailles WebP) lancé tout de suite ; la clé est notée dès qu'elle est connue.
  const uploading = timed("photo enregistrée", processImage(file, "product", draftId));
  void uploading.then((u) => {
    if (u.ok) ctx.inputImageKey = u.image.key;
  });
  const aiSceneCount = options.extraCount;
  // En même temps : copie 800 px EN MÉMOIRE pour le texte (mêmes contrôles que l'envoi) + plafond du site, vérifié
  // une fois pour toutes les parties payantes demandées.
  const [textPhoto, overBudget] = await Promise.all([readReferenceImage(file), budgetError(plannedCostUsd(aiSceneCount, references.length, aiWebSearchEnabled()))]);
  const guard = () => {
    if (overBudget) throw overBudget;
  };
  // Un seul exemplaire mis en avant, sauf lot / pack (d'après le nom saisi et les notes pour l'IA).
  const singleItem = !isMultiPack(hints.name, hints.notes);

  const textPart = (photo: Promise<Buffer | null>) =>
    runPart<DraftText>(ctx, "TEXT", "openai", "", async () => {
      guard();
      // Liste COMPLÈTE des catégories (y compris masquées), avec des exemples de produits déjà rangés.
      // + corrections récentes du magasin (apprentissage : la dernière correction l'emporte).
      const [categories, corrections, main] = await Promise.all([categoriesWithExamples(), recentCorrections(), photo]);
      if (!main) throw new AiError("bad_response", "photo illisible pour le texte");
      const result = await generateProductText([main, ...references.map((r) => r.webp)], hints, categories, corrections);
      await uploading; // historique (ai_generations) : rattaché à la photo enregistrée
      return {
        value: result.suggestion,
        output: result.suggestion,
        model: result.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        // + recherches web éventuelles (outil OpenAI, facturé à l'appel).
        costUsd: estimateCostUsd(result.model, result.inputTokens, result.outputTokens) + result.webSearches * WEB_SEARCH_CALL_USD,
      };
    });
  // TEXTE : démarré MAINTENANT (n'attend ni l'enregistrement de la photo ni le détourage).
  const earlyText = textPhoto.ok ? timed("texte", textPart(Promise.resolve(textPhoto.webp))) : null;

  const uploaded = await uploading;
  if (!uploaded.ok) {
    // Photo refusée : le texte éventuellement lancé n'est rattaché à rien (proposition refusée, coût tracé).
    if (earlyText) {
      await earlyText;
      await prisma.aiGeneration.updateMany({ where: { draftId, status: "PENDING" }, data: { status: "REJECTED", decidedAt: new Date() } });
    }
    return { ok: false, message: uploaded.error };
  }
  const original = toDraftImage(uploaded.image);
  ctx.inputImageKey = original.key;
  await prisma.productDraft.create({
    data: { id: draftId, originalKey: original.key, originalWidth: original.width, originalHeight: original.height, adminUserId },
  });

  // « Aucune » photo IA : ni détourage ni fond blanc — la photo d'origine, telle quelle, sera la photo principale.
  const keepOriginal = aiSceneCount === 0;
  const full = keepOriginal ? null : await localStorage.read(`${original.key}-orig.webp`);
  if (!keepOriginal && !full) return { ok: false, message: "Photo introuvable après l'envoi. Réessayez." };

  // Détourage de la photo (≈ 2,5 s) fait UNE fois : photo fond blanc + emballage de la photo hybride.
  const cutout = keepOriginal ? null : cutoutProduct(full!, { singleItem });
  cutout?.catch(() => {}); // erreur traitée par chaque partie qui l'utilise
  const studio = keepOriginal
    ? Promise.resolve(null)
    : timed("fond blanc", runPart<DraftImage>(ctx, "IMAGE_STUDIO", "local", "isnet-general-use", async () => {
        const image = toDraftImage(await storePng(await composeWhite(await cutout!), draftId, "studio.png"));
        return { value: image, output: { ...image, role: "studio" }, model: "isnet-general-use", costUsd: 0 };
      }));
  // Repli (copie en mémoire illisible, cas très rare) : texte à partir de la taille 800 enregistrée.
  const text = earlyText ?? timed("texte", textPart(localStorage.read(`${original.key}-800.webp`)));
  // Photos IA : nom proposé par l'IA texte (≈ 3 s, bien avant la fin d'une photo IA ≈ 20 s) — il dit au générateur
  // d'image ce qu'est le produit (ex. « Agrafes … » → emballage + échantillon d'agrafes). Nom saisi si le texte échoue.
  // + détection « lot de petits articles » (contents : pièce, nombre, échelle) qui décide de la photo hybride.
  const textForImages = () =>
    Promise.race([
      text.then((t) => (t.ok ? { name: t.value.name, contents: t.value.contents ?? null } : null)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 35_000)), // recherche web comprise
    ]).then((t) => ({ name: t?.name || hints.name, contents: t?.contents ?? null }));
  /** Photo HYBRIDE : emballage détouré d'origine + échantillon du contenu généré seul, composés par le code. */
  const hybridPhoto = async (sample: ContentsSample, slot: ExtraSlot) => {
    const [pack, generated] = await Promise.all([cutout!, generateContentsSample(sample)]);
    const image: DraftImage = { ...toDraftImage(await storePng(await composePackWithContents(pack, generated.cut, sample.widthRatio), draftId, `${slot}.png`)), composite: "contents" };
    return {
      value: image,
      output: { ...image, role: "extra", slot, contents: sample },
      model: generated.model,
      inputTokens: generated.inputTokens,
      outputTokens: generated.outputTokens,
      costUsd: estimateImageCostUsd(generated.model, generated.inputTokens, generated.outputTokens),
    };
  };
  const background = options.sceneBackground ?? DEFAULT_SCENE_BACKGROUND;
  // Libellé de la 1re photo IA : « emballage restauré + pièces » si l'IA texte a détecté un lot de pièces.
  let restoredWithParts = false;
  const aiScenes = aiSceneCount > 0
    ? ([0, 1] as const).slice(0, aiSceneCount).map((index) => {
        const slot: ExtraSlot = index === 0 ? "ai-0" : "ai-1";
        return timed(`photo IA ${index + 1}`, runPart<DraftImage>(ctx, "IMAGE_SCENE", "openai", "", async () => {
          guard();
          const { name, contents } = await textForImages();
          // Lot de pièces détecté par l'IA texte : 1re photo IA = emballage RESTAURÉ par l'IA + pièces posées devant ;
          // 2e = photo HYBRIDE fidèle au pixel (emballage d'origine + échantillon généré) pour comparer.
          if (index === 1 && contents) return hybridPhoto(contents, slot);
          const parts = index === 0 && contents ? { itemEn: contents.itemEn, count: contents.count } : null;
          if (parts) restoredWithParts = true;
          const result = await sceneFromOpenAi(full!, index, background, singleItem, references.map((r) => r.png), { name, notes: hints.notes, reference: hints.reference, parts });
          const image = toDraftImage(await storePng(result.png, draftId, `${slot}.png`));
          return {
            value: image,
            output: { ...image, role: "extra", slot },
            model: result.model,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            costUsd: estimateImageCostUsd(result.model, result.inputTokens, result.outputTokens),
          };
        })).then((part): DraftExtra => ({
          slot,
          label:
            part.ok && part.value.composite === "contents"
              ? "Emballage d'origine + contenu (IA)"
              : index === 0 && restoredWithParts
                ? "Studio IA : emballage restauré + pièces"
                : aiSceneLabel(background, index, secondViewFor(references.length)),
          part,
        }));
      })
    : [];
  const [studioResult, textResult, extras] = await Promise.all([studio, text, Promise.all(aiScenes)]);
  // Bannière animée (en plus des photos) : seulement avec au moins une photo IA réussie. Ne fait JAMAIS échouer la proposition.
  const banner = await timed("bannière GIF", draftBanner(draftId, studioResult?.ok ? studioResult.value.key : original.key, extras));
  // Journal du serveur : où passe le temps (« prêt en 4.2 s — photo enregistrée 1.1 s, texte 3.9 s, fond blanc 4.2 s »).
  console.info(`[IA] Brouillon ${draftId} prêt en ${elapsed()} s — ${timings.join(", ")}`);
  return { ok: true, draftId, original, studio: studioResult, extras, text: textResult, banner };
}

/** Photo fond blanc (ou d'origine) + 1re photo IA réussie → bannière animée ; null si impossible (journalisé). */
async function draftBanner(draftId: string, baseKey: string, extras: readonly DraftExtra[]): Promise<ProductBanner | null> {
  const ai = extras.find((e) => e.part.ok);
  if (!ai || !ai.part.ok) return null;
  try {
    const photos = await Promise.all([baseKey, ai.part.value.key].map((key) => localStorage.read(`${key}-800.webp`)));
    return await createProductBanner(draftId, photos.filter((p): p is Buffer => p !== null));
  } catch (error) {
    console.error(`[IA] Brouillon ${draftId} : bannière non créée :`, error);
    return null;
  }
}

type ImageOutput = DraftImage & { role: "studio" | "extra"; slot?: ExtraSlot };

/**
 * Rattache les photos CHOISIES au produit créé, dans l'ordre de l'admin (la 1re = principale) ;
 * supprime les fichiers non retenus. La photo d'origine, si elle n'est pas publiée, reste en sauvegarde
 * sur la photo principale (« Revenir à la photo d'origine »).
 */
export async function attachDraftToProduct(productId: string, draftId: string, choice: DraftChoice): Promise<{ ok: true; count: number; rotationErrors: number } | { ok: false; message: string }> {
  const draft = await prisma.productDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.consumedAt) return { ok: false, message: "Les photos générées ont expiré : ajoutez-les depuis la fiche." };
  const generations = await prisma.aiGeneration.findMany({ where: { draftId, status: "PENDING" } });
  const outputOf = (g: (typeof generations)[number]) => g.output as unknown as ImageOutput;
  const imageGens = generations.filter((g) => g.type !== "TEXT");
  const slotOf = (g: (typeof generations)[number]): DraftSlot | undefined => (outputOf(g).role === "studio" ? "studio" : outputOf(g).slot);
  const genBySlot = new Map(imageGens.flatMap((g) => (slotOf(g) ? [[slotOf(g)!, g] as const] : [])));

  // Ordre final de l'admin. « upload » = photo ajoutée à la main : emplacement laissé libre, rempli juste
  // après par l'envoi du fichier (1er emplacement libre), puis compacté (compactProductImages).
  const order = normalizeOrder(choice.order, new Set<DraftSlot>(["original", ...genBySlot.keys()]));
  const slots = order.flatMap((item, position) => (item === UPLOAD_ITEM ? [] : [{ slot: item, position }]));
  if (slots.length === 0) return { ok: false, message: "Aucune photo choisie : ajoutez la photo principale depuis la fiche." };
  // Photo d'origine non publiée → sauvegarde sur la 1re photo générée retenue (jamais les deux : un même fichier
  // serait supprimé deux fois).
  const backupOriginal = !slots.some((s) => s.slot === "original");

  const rows = slots.map(({ slot, position }, index) => {
    if (slot === "original") {
      return { position, storageKey: draft.originalKey, width: draft.originalWidth, height: draft.originalHeight, source: "ORIGINAL" as const, originalStorageKey: null };
    }
    const g = genBySlot.get(slot)!;
    return {
      position,
      storageKey: outputOf(g).key,
      width: outputOf(g).width,
      height: outputOf(g).height,
      // Image IA : redessinée. Fond blanc : produit d'origine, fond remplacé.
      source: g.type === "IMAGE_SCENE" ? ("AI_GENERATED" as const) : ("AI_STUDIO" as const),
      originalStorageKey: index === 0 && backupOriginal ? draft.originalKey : null,
    };
  });
  const usedGens = slots.flatMap(({ slot }) => (slot === "original" ? [] : [genBySlot.get(slot)!]));
  const unused = imageGens.filter((g) => !usedGens.includes(g)).map((g) => outputOf(g).key);

  const result = await prisma.$transaction(async (tx) => {
    if ((await tx.productImage.count({ where: { productId } })) > 0) return null; // produit déjà illustré
    await tx.productImage.createMany({ data: rows.map((r) => ({ ...r, productId })) });
    const accepted = new Set([...usedGens.map((g) => g.id), ...generations.filter((g) => g.type === "TEXT").map((g) => g.id)]);
    for (const g of generations) {
      await tx.aiGeneration.update({ where: { id: g.id }, data: { productId, status: accepted.has(g.id) ? "ACCEPTED" : "REJECTED", decidedAt: new Date() } });
    }
    await tx.aiGeneration.updateMany({ where: { draftId, status: "FAILED" }, data: { productId } });
    await tx.productDraft.update({ where: { id: draftId }, data: { consumedAt: new Date() } });
    return rows.length;
  });
  if (result === null) return { ok: false, message: "Ce produit a déjà des photos : les photos générées n'ont pas été ajoutées." };
  await Promise.all(unused.map((key) => deleteImageFiles(key, "product")));
  // Rotations choisies dans l'aperçu : appliquées MAINTENANT seulement (produit créé), photo par photo
  // (la photo d'origine gardée en sauvegarde est pivotée avec elle, voir rotateImage).
  let rotationErrors = 0;
  for (const { slot, position } of slots) {
    const rotation = choice.rotations?.[slot];
    if (!rotation) continue;
    const image = await prisma.productImage.findUnique({ where: { productId_position: { productId, position } }, select: { id: true } });
    if (!image) continue;
    const rotated = await rotateImage(image.id, rotation);
    if (!rotated.ok) {
      rotationErrors++;
      console.error(`[IA] rotation de la photo ${position + 1} non appliquée :`, rotated.message);
    }
  }
  return { ok: true, count: result, rotationErrors };
}

/** Abandon (nouvelle photo, page quittée) : fichiers supprimés, propositions refusées. */
export async function discardDraft(draftId: string): Promise<void> {
  const draft = await prisma.productDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.consumedAt) return;
  const generations = await prisma.aiGeneration.findMany({ where: { draftId, status: "PENDING", type: { not: "TEXT" } } });
  await Promise.all([
    deleteImageFiles(draft.originalKey, "product"),
    removeProductBanners([draft.originalKey]),
    ...generations.map((g) => deleteImageFiles((g.output as unknown as ImageOutput).key, "product")),
  ]);
  await prisma.aiGeneration.updateMany({ where: { draftId, status: "PENDING" }, data: { status: "REJECTED", decidedAt: new Date() } });
  await prisma.productDraft.delete({ where: { id: draftId } });
}

async function cleanupStaleDrafts(): Promise<void> {
  const stale = await prisma.productDraft.findMany({
    where: { consumedAt: null, createdAt: { lt: new Date(Date.now() - DRAFT_TTL_MS) } },
    select: { id: true },
  });
  for (const d of stale) await discardDraft(d.id);
}
