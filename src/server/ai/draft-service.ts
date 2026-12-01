// Brouillon IA d'un NOUVEAU produit (page « Nouveau produit », bouton « Générer avec l'IA »).
// Sans authentification : appelé par draft-actions.ts, qui vérifie l'admin AVANT.
//
// 1. createProductDraft : la photo envoyée est enregistrée, puis EN PARALLÈLE :
//      - détourage local UNE fois → photo principale fond blanc + 2 montages (studio, table),
//        produit intact au pixel près, gratuit ;
//      - nom + description (petit modèle OpenAI « vision », ≈ 0,001 $) ;
//      - en option (case cochée) : 2 mises en scène redessinées par OpenAI (≈ 0,05 $ chacune).
//    Chaque partie peut échouer seule : les autres restent utilisables.
//    Plafond mensuel du site vérifié AVANT tout appel payant (budget.ts).
// 2. attachDraftToProduct : après « Créer le produit », SEULES les photos choisies par l'admin
//    sont rattachées, DANS SON ORDRE (la 1re = principale) ; les autres fichiers sont supprimés.
// 3. Brouillon abandonné (page fermée) : tout est supprimé après 24 h.
import "server-only";

import { prisma } from "@/lib/prisma";
import { deleteImageFiles, processImage, type ProcessedImage } from "@/server/media/images";
import { localStorage } from "@/server/media/storage";
import type { AiGenerationType } from "@/generated/prisma/client";
import { isMultiPack } from "@/lib/multi-pack";
import { DEFAULT_SCENE_BACKGROUND, type ExtraCount, type ExtraKind, type SceneBackground } from "@/lib/ai-costs";
import { currentKeyHint } from "./client";
import { ACCOUNT_ACTION_KINDS, AiError, classifyOpenAiError, KEY_ERROR_KINDS, logAiError } from "./errors";
import { generateProductText } from "./product-text";
import { estimateCostUsd, withCategoryExamples, type CategorySuggestion, type ProductTextHints } from "./product-text-prompt";
import { budgetError, plannedCostUsd } from "./budget";
import { estimateImageCostUsd, sceneFromOpenAi } from "./scenes-openai";
import { composeMontage, composeWhite, cutoutProduct, MONTAGE_LABELS, type CutoutProduct, type MontageStyle } from "./studio-cutout";
import { aiSceneLabel, montageSource, normalizeOrder, secondViewFor, UPLOAD_ITEM, type DraftChoice, type DraftSlot, type ExtraSlot } from "./draft-order";
import { rotateImage } from "@/server/products/images-service";

export { EXTRA_SLOTS, type DraftChoice, type DraftSlot, type ExtraSlot } from "./draft-order";

export type DraftImage = { key: string; width: number; height: number };
export type DraftPart<T> = { ok: true; value: T } | { ok: false; message: string; accountAction: boolean };
export type DraftText = { name: string; description: string; category: CategorySuggestion | null };
export type DraftExtra = { slot: ExtraSlot; kind: "montage" | "ai"; label: string; part: DraftPart<DraftImage> };
export type DraftResult =
  | {
      ok: true;
      draftId: string;
      original: DraftImage;
      studio: DraftPart<DraftImage>;
      extras: DraftExtra[];
      text: DraftPart<DraftText>;
    }
  | { ok: false; message: string };

const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
const MONTAGES: { slot: ExtraSlot; style: MontageStyle }[] = [
  { slot: "montage-studio", style: "studio" },
  { slot: "montage-table", style: "table" },
];

type PartOutcome = { value: unknown; output: object; model: string; inputTokens?: number; outputTokens?: number; costUsd: number };

/** Exécute une partie, l'enregistre dans ai_generations (PENDING ou FAILED) et la traduit pour l'interface. */
async function runPart<T>(
  ctx: { draftId: string; adminUserId: string; inputImageKey: string },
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
  /** extraCount : 0 à 2 photos supplémentaires ; extraKind : montages locaux (gratuits) ou mises en scène IA. */
  options: { extraCount: ExtraCount; extraKind: ExtraKind; sceneBackground?: SceneBackground },
): Promise<DraftResult> {
  await cleanupStaleDrafts();
  const draftId = crypto.randomUUID();
  const uploaded = await processImage(file, "product", draftId);
  if (!uploaded.ok) return { ok: false, message: uploaded.error };
  const original = toDraftImage(uploaded.image);
  await prisma.productDraft.create({
    data: { id: draftId, originalKey: original.key, originalWidth: original.width, originalHeight: original.height, adminUserId },
  });

  const [full, medium] = await Promise.all([
    localStorage.read(`${original.key}-orig.webp`),
    localStorage.read(`${original.key}-800.webp`),
  ]);
  if (!full || !medium) return { ok: false, message: "Photo introuvable après l'envoi. Réessayez." };
  const ctx = { draftId, adminUserId, inputImageKey: original.key };

  // Plafond du site : vérifié une fois pour toutes les parties payantes demandées.
  const aiSceneCount = options.extraKind === "ai" ? options.extraCount : 0;
  const montageCount = options.extraKind === "montage" ? options.extraCount : 0;
  const overBudget = await budgetError(plannedCostUsd(aiSceneCount, references.length));
  const guard = () => {
    if (overBudget) throw overBudget;
  };

  // Un seul exemplaire mis en avant, sauf lot / pack (d'après le nom saisi et les notes pour l'IA).
  const singleItem = !isMultiPack(hints.name, hints.notes);
  // Détourage UNE fois, réutilisé pour la photo principale et les montages.
  const cutout: Promise<CutoutProduct> = cutoutProduct(full, { singleItem });
  cutout.catch(() => {}); // l'erreur est traitée par chaque partie qui l'attend

  const studio = runPart<DraftImage>(ctx, "IMAGE_STUDIO", "local", "isnet-general-use", async () => {
    const image = toDraftImage(await storePng(await composeWhite(await cutout), draftId, "studio.png"));
    return { value: image, output: { ...image, role: "studio" }, model: "isnet-general-use", costUsd: 0 };
  });
  const montages = MONTAGES.slice(0, montageCount).map(({ slot, style }, montageIndex) => {
    let fromReference = false;
    return runPart<DraftImage>(ctx, "IMAGE_STUDIO", "local", "isnet-general-use", async () => {
      // Autre face réelle (photo de référence détourée) ; si son détourage échoue, la photo principale.
      let source = await cutout;
      if (montageSource(montageIndex, references.length) === "reference") {
        try {
          source = await cutoutProduct(references[0]!.png, { singleItem });
          fromReference = true;
        } catch {
          // sans gravité : montage de la face principale
        }
      }
      const image = toDraftImage(await storePng(await composeMontage(source, style), draftId, `${slot}.png`));
      return { value: image, output: { ...image, role: "extra", slot }, model: "isnet-general-use", costUsd: 0 };
    }).then((part): DraftExtra => ({
      slot,
      kind: "montage",
      label: fromReference ? `${MONTAGE_LABELS[style]} · autre face (photo 2)` : MONTAGE_LABELS[style],
      part,
    }));
  });
  const background = options.sceneBackground ?? DEFAULT_SCENE_BACKGROUND;
  const aiScenes = aiSceneCount > 0
    ? ([0, 1] as const).slice(0, aiSceneCount).map((index) => {
        const slot: ExtraSlot = index === 0 ? "ai-0" : "ai-1";
        return runPart<DraftImage>(ctx, "IMAGE_SCENE", "openai", "", async () => {
          guard();
          const result = await sceneFromOpenAi(full, index, background, singleItem, references.map((r) => r.png));
          const image = toDraftImage(await storePng(result.png, draftId, `${slot}.png`));
          return {
            value: image,
            output: { ...image, role: "extra", slot },
            model: result.model,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            costUsd: estimateImageCostUsd(result.model, result.inputTokens, result.outputTokens),
          };
        }).then((part): DraftExtra => ({ slot, kind: "ai", label: aiSceneLabel(background, index, secondViewFor(references.length)), part }));
      })
    : [];
  const text = runPart<DraftText>(ctx, "TEXT", "openai", "", async () => {
    guard();
    // Liste COMPLÈTE des catégories (y compris masquées), avec des exemples de produits déjà rangés.
    const categories = await categoriesWithExamples();
    const result = await generateProductText([medium, ...references.map((r) => r.webp)], hints, categories);
    return {
      value: result.suggestion,
      output: result.suggestion,
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      costUsd: estimateCostUsd(result.model, result.inputTokens, result.outputTokens),
    };
  });

  const [studioResult, textResult, extras] = await Promise.all([studio, text, Promise.all([...montages, ...aiScenes])]);
  return { ok: true, draftId, original, studio: studioResult, extras, text: textResult };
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
      // Image IA : redessinée. Fond blanc / montage local : produit d'origine, fond remplacé.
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
