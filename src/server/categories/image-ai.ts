// IMAGE DE CATÉGORIE générée par l'IA (OpenAI), style studio identique pour toutes les catégories
// (consigne : src/server/ai/category-image-prompt.ts). Voir docs/categories.md › « Image de la catégorie ».
//
// Deux usages :
//  - admin, bouton « Générer avec l'IA » : l'image est proposée (ai_generations PENDING) et n'est appliquée qu'au
//    clic sur « Enregistrer » (claimCategoryImage). Le serveur ne reçoit jamais une clé de fichier du navigateur :
//    seulement l'identifiant de la génération, revérifié ici (type, statut, âge) ;
//  - automatique : nouvelle catégorie sans image (admin ou créée par l'IA avec un produit) et images manquantes des
//    catégories existantes (npm run categories:images) → autoGenerateCategoryImage, appliquée directement.
// Garde-fous : interrupteur IA (Paramètres › Assistant IA), clé, plafond mensuel du site (budget.ts).
// Les propositions abandonnées (fenêtre fermée sans enregistrer) sont supprimées après 24 h (purgeStaleCategoryImages).
import "server-only";

import { toFile } from "openai";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { mediaUrl } from "@/lib/media";
import { budgetError } from "@/server/ai/budget";
import {
  buildCategoryImagePrompt,
  CATEGORY_IMAGE_MAX_EXAMPLES,
  CATEGORY_IMAGE_MAX_REFERENCES,
  CATEGORY_IMAGE_SIZE,
} from "@/server/ai/category-image-prompt";
import { currentKeyHint, isAiFeatureEnabled, openai } from "@/server/ai/client";
import { AiError, classifyOpenAiError, KEY_ERROR_KINDS, logAiError } from "@/server/ai/errors";
import { aiImageModel, estimateImageCostUsd } from "@/server/ai/scenes-openai";
import { deleteImageFiles, processImage } from "@/server/media/images";
import { localStorage } from "@/server/media/storage";

/** Dépense prévue (prudente) d'une image de catégorie : format paysage + photos de référence. */
export const CATEGORY_IMAGE_PLANNED_USD = { base: 0.09, perReference: 0.015 } as const;
/** Proposition non enregistrée : supprimée après ce délai. */
export const CATEGORY_IMAGE_PENDING_TTL_MS = 24 * 60 * 60 * 1000;

export const AI_PAUSED_MESSAGE = "L'assistant IA est en pause (Paramètres › Assistant IA). Vous pouvez choisir une image manuellement.";

/** Interrupteur IA sur « pause » (ou mode présentation client) : aucun appel, aucune dépense. */
export class AiPausedError extends Error {
  constructor() {
    super(AI_PAUSED_MESSAGE);
    this.name = "AiPausedError";
  }
}

export type CategoryImageContext = { examples: string[]; references: Buffer[] };

/**
 * Produits de la catégorie (publiés et mis en avant d'abord, puis les plus récents) : noms cités en exemples et
 * photos principales jointes comme références (taille 800, convertie en PNG). Catégorie nouvelle : rien.
 */
export async function categoryImageContext(categoryId: string | null): Promise<CategoryImageContext> {
  if (!categoryId) return { examples: [], references: [] };
  const products = await prisma.product.findMany({
    where: { categoryId },
    orderBy: [{ status: "desc" }, { isFeatured: "desc" }, { createdAt: "desc" }],
    take: CATEGORY_IMAGE_MAX_EXAMPLES,
    select: { name: true, images: { where: { position: 0 }, select: { storageKey: true }, take: 1 } },
  });
  const references: Buffer[] = [];
  for (const product of products) {
    const key = product.images[0]?.storageKey;
    if (!key || references.length >= CATEGORY_IMAGE_MAX_REFERENCES) continue;
    const webp = await localStorage.read(`${key}-800.webp`);
    if (webp) references.push(await sharp(webp).png().toBuffer());
  }
  return { examples: products.map((p) => p.name), references };
}

type Generated = { png: Buffer; model: string; inputTokens: number; outputTokens: number };

/** Appel OpenAI : images.edit avec les photos de référence, sinon images.generate (texte seul). */
async function requestImage(prompt: string, references: Buffer[]): Promise<Generated> {
  const model = aiImageModel();
  const client = await openai(); // not_configured / malformed_key / key_unreadable levées ici, avant tout envoi
  const common = { model, prompt, size: CATEGORY_IMAGE_SIZE, quality: "medium", output_format: "png" } as const;
  const response = references.length
    ? await client.images.edit(
        {
          ...common,
          image: await Promise.all(references.map((png, i) => toFile(png, `produit-${i + 1}.png`, { type: "image/png" }))),
          background: "opaque",
        },
        { timeout: 180_000 },
      )
    : await client.images.generate({ ...common, background: "opaque" }, { timeout: 180_000 });
  const b64 = response.data?.[0]?.b64_json;
  if (!b64) throw new AiError("bad_response", "aucune image renvoyée");
  return { png: Buffer.from(b64, "base64"), model, inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 };
}

export type CategoryImageRequest = {
  /** Catégorie existante (exemples + photos de ses produits) ; null pour une catégorie en cours de création. */
  categoryId: string | null;
  name: string;
  description?: string | null;
  adminUserId?: string | null;
  /** PENDING : proposition à valider (« Enregistrer ») ; ACCEPTED : appliquée directement (automatique). */
  status: "PENDING" | "ACCEPTED";
};

export type GeneratedCategoryImage = { generationId: string; key: string; previewUrl: string };

/**
 * Génère, convertit (WebP 320 / 800) et enregistre l'image ; trace la génération (coût compris) dans ai_generations.
 * Lève AiError (message pour l'admin : error.message) : IA en pause, clé, plafond, OpenAI…
 */
export async function generateCategoryImage(request: CategoryImageRequest): Promise<GeneratedCategoryImage> {
  if (!(await isAiFeatureEnabled())) throw new AiPausedError();
  const context = await categoryImageContext(request.categoryId);
  const planned = CATEGORY_IMAGE_PLANNED_USD.base + context.references.length * CATEGORY_IMAGE_PLANNED_USD.perReference;
  const overBudget = await budgetError(planned);
  if (overBudget) throw overBudget;

  const prompt = buildCategoryImagePrompt({ name: request.name, description: request.description, examples: context.examples, referenceCount: context.references.length });
  const started = Date.now();
  let generated: Generated;
  try {
    generated = await requestImage(prompt, context.references);
  } catch (error) {
    const aiError = classifyOpenAiError(error);
    logAiError(`Image de catégorie « ${request.name} »`, aiError, KEY_ERROR_KINDS.includes(aiError.kind) ? await currentKeyHint() : null);
    if (aiError.kind !== "not_configured") {
      await prisma.aiGeneration
        .create({
          data: {
            type: "IMAGE_CATEGORY",
            status: "FAILED",
            categoryId: request.categoryId,
            adminUserId: request.adminUserId ?? null,
            provider: "openai",
            model: aiImageModel(),
            durationMs: Date.now() - started,
            errorMessage: `${aiError.kind}: ${aiError.detail ?? ""}`.slice(0, 500),
          },
        })
        .catch(() => {});
    }
    throw aiError;
  }

  const processed = await processImage(new File([new Uint8Array(generated.png)], "categorie.png", { type: "image/png" }), "category");
  if (!processed.ok) throw new AiError("bad_response", `image inutilisable : ${processed.error}`);
  try {
    const row = await prisma.aiGeneration.create({
      data: {
        type: "IMAGE_CATEGORY",
        status: request.status,
        categoryId: request.categoryId,
        adminUserId: request.adminUserId ?? null,
        output: { imageKey: processed.image.key },
        provider: "openai",
        model: generated.model,
        inputTokens: generated.inputTokens,
        outputTokens: generated.outputTokens,
        imagesCount: 1,
        estimatedCostUsd: estimateImageCostUsd(generated.model, generated.inputTokens, generated.outputTokens) || planned,
        durationMs: Date.now() - started,
        decidedAt: request.status === "ACCEPTED" ? new Date() : null,
      },
      select: { id: true },
    });
    return { generationId: row.id, key: processed.image.key, previewUrl: mediaUrl(processed.image.key, 800) };
  } catch (error) {
    await deleteImageFiles(processed.image.key, "category").catch(() => {});
    throw error;
  }
}

const imageKeyOf = (output: unknown): string | null => {
  const key = (output as { imageKey?: unknown } | null)?.imageKey;
  return typeof key === "string" && key.startsWith("categories/") ? key : null;
};

/**
 * « Enregistrer » avec l'image proposée : clé de l'image si la génération existe, est une image de catégorie,
 * toujours en attente et récente ; sinon null (identifiant inventé, déjà utilisé, abandonné, expiré).
 */
export async function pendingCategoryImageKey(generationId: string): Promise<string | null> {
  const row = await prisma.aiGeneration.findFirst({
    where: { id: generationId, type: "IMAGE_CATEGORY", status: "PENDING", createdAt: { gte: new Date(Date.now() - CATEGORY_IMAGE_PENDING_TTL_MS) } },
    select: { output: true },
  });
  return row ? imageKeyOf(row.output) : null;
}

/** Après l'enregistrement de la catégorie : la proposition est acceptée et rattachée à la catégorie. */
export async function acceptCategoryImage(generationId: string, categoryId: string): Promise<void> {
  await prisma.aiGeneration.updateMany({
    where: { id: generationId, type: "IMAGE_CATEGORY", status: "PENDING" },
    data: { status: "ACCEPTED", categoryId, decidedAt: new Date() },
  });
}

/** Proposition écartée (nouvelle génération, autre image, retrait) : refusée et fichiers supprimés. */
export async function discardCategoryImage(generationId: string): Promise<void> {
  const row = await prisma.aiGeneration.findFirst({ where: { id: generationId, type: "IMAGE_CATEGORY", status: "PENDING" }, select: { output: true } });
  if (!row) return;
  const { count } = await prisma.aiGeneration.updateMany({
    where: { id: generationId, status: "PENDING" },
    data: { status: "REJECTED", decidedAt: new Date() },
  });
  const key = imageKeyOf(row.output);
  // Supprimée seulement si cette demande l'a refusée (et qu'aucune catégorie ne l'utilise).
  if (count && key && !(await prisma.category.findFirst({ where: { imageKey: key }, select: { id: true } }))) {
    await deleteImageFiles(key, "category").catch(() => {});
  }
}

/** Propositions jamais enregistrées depuis plus de 24 h : refusées, fichiers supprimés. */
export async function purgeStaleCategoryImages(): Promise<number> {
  const stale = await prisma.aiGeneration.findMany({
    where: { type: "IMAGE_CATEGORY", status: "PENDING", createdAt: { lt: new Date(Date.now() - CATEGORY_IMAGE_PENDING_TTL_MS) } },
    select: { id: true },
    take: 50,
  });
  for (const { id } of stale) await discardCategoryImage(id);
  return stale.length;
}

export type AutoImageResult = { status: "generated"; key: string } | { status: "skipped"; reason: string };

/**
 * Image AUTOMATIQUE d'une catégorie qui n'en a pas (nouvelle catégorie, ou images manquantes) : générée puis
 * appliquée directement. Jamais d'écrasement : si une image a été choisie entre-temps, la nouvelle est supprimée.
 * IA en pause ou non configurée : rien (la tuile garde la photo d'un produit, sinon le pictogramme).
 */
export async function autoGenerateCategoryImage(categoryId: string): Promise<AutoImageResult> {
  if (!(await isAiFeatureEnabled())) return { status: "skipped", reason: "assistant IA en pause" };
  const category = await prisma.category.findUnique({ where: { id: categoryId }, select: { name: true, description: true, imageKey: true } });
  if (!category) return { status: "skipped", reason: "catégorie introuvable" };
  if (category.imageKey) return { status: "skipped", reason: "image déjà définie" };
  const image = await generateCategoryImage({ categoryId, name: category.name, description: category.description, status: "ACCEPTED" });
  const { count } = await prisma.category.updateMany({ where: { id: categoryId, imageKey: null }, data: { imageKey: image.key } });
  if (!count) {
    await deleteImageFiles(image.key, "category").catch(() => {});
    return { status: "skipped", reason: "image choisie entre-temps" };
  }
  return { status: "generated", key: image.key };
}
