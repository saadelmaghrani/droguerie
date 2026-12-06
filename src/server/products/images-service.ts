// Photos des produits : 3 emplacements (0 = principale, 1 et 2 = secondaires).
// Sans authentification : appelé par image-actions.ts, qui vérifie l'admin d'abord.
import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import sharp from "sharp";
import { deleteImageFiles, rotateStoredImage, type ProcessedImage } from "@/server/media/images";
import { sharpAngle, type QuarterTurn } from "@/lib/image-rotation";
import { localStorage } from "@/server/media/storage";

export const MAX_PRODUCT_IMAGES = 3;
export type ImageServiceResult = { ok: true; message: string } | { ok: false; message: string };

/** Photo modifiée ou supprimée entre la lecture et l'écriture (autre onglet, double clic). */
const CHANGED: ImageServiceResult = { ok: false, message: "La photo a été modifiée entre-temps. Rechargez la page." };

/** Fichiers devenus inutiles, APRÈS l'enregistrement : au mieux (un échec est journalisé, jamais renvoyé). */
async function deleteFilesQuietly(keys: (string | null)[]): Promise<void> {
  await Promise.all(
    keys
      .filter((k): k is string => Boolean(k))
      .map((k) => deleteImageFiles(k, "product").catch((error) => console.error("[photos] ancien fichier non supprimé :", error))),
  );
}

/** Photo à enregistrer : fichiers traités + origine (studio automatique ou photo telle quelle). */
export type NewProductImage = ProcessedImage & { source?: "ORIGINAL" | "AI_STUDIO"; originalStorageKey?: string | null };

async function deleteNewImageFiles(image: NewProductImage) {
  await Promise.all([image.key, image.originalStorageKey].filter((k): k is string => Boolean(k)).map((k) => deleteImageFiles(k, "product")));
}

const imageData = (image: NewProductImage) => ({
  storageKey: image.key,
  width: image.width,
  height: image.height,
  source: image.source ?? "ORIGINAL",
  originalStorageKey: image.originalStorageKey ?? null,
});

export type ProductImageRow = { id: string; position: number; storageKey: string; width: number; height: number };

const NOT_FOUND: ImageServiceResult = { ok: false, message: "Cette photo n'existe plus." };

export async function listProductImages(productId: string): Promise<ProductImageRow[]> {
  return prisma.productImage.findMany({
    where: { productId },
    orderBy: { position: "asc" },
    select: { id: true, position: true, storageKey: true, width: true, height: true },
  });
}

export async function countProductImages(productId: string): Promise<number> {
  return prisma.productImage.count({ where: { productId } });
}

/** Ajoute une photo au premier emplacement libre. En cas d'échec, les fichiers sont supprimés. */
export async function addProductImage(productId: string, image: NewProductImage): Promise<ImageServiceResult> {
  try {
    const position = await prisma.$transaction(async (tx) => {
      const used = new Set((await tx.productImage.findMany({ where: { productId }, select: { position: true } })).map((i) => i.position));
      const free = [0, 1, 2].find((p) => !used.has(p));
      if (free === undefined) return null;
      await tx.productImage.create({
        data: { productId, position: free, ...imageData(image) },
      });
      return free;
    });
    if (position === null) {
      await deleteNewImageFiles(image);
      return { ok: false, message: `Ce produit a déjà ${MAX_PRODUCT_IMAGES} photos. Supprimez-en une d'abord.` };
    }
    return { ok: true, message: position === 0 ? "Photo principale ajoutée." : "Photo ajoutée." };
  } catch (error) {
    await deleteNewImageFiles(image);
    // Deux envois simultanés sur le même emplacement : la base refuse le second (unicité).
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, message: "Un autre envoi est en cours sur ce produit. Réessayez." };
    }
    throw error;
  }
}

/** Remplace le fichier d'une photo existante (même emplacement). */
export async function replaceProductImage(imageId: string, image: NewProductImage): Promise<ImageServiceResult> {
  const current = await prisma.productImage.findUnique({ where: { id: imageId } });
  if (!current) {
    await deleteNewImageFiles(image);
    return NOT_FOUND;
  }
  // Mise à jour seulement si la photo n'a pas changé entre-temps (autre onglet : remplacement, suppression, rotation).
  const { count } = await prisma.productImage.updateMany({
    where: { id: imageId, storageKey: current.storageKey, originalStorageKey: current.originalStorageKey },
    data: imageData(image),
  });
  if (count !== 1) {
    await deleteNewImageFiles(image);
    return CHANGED;
  }
  // Photo fond studio remplacée : sa version originale conservée n'a plus d'usage non plus.
  await deleteFilesQuietly([current.storageKey, current.originalStorageKey]);
  return { ok: true, message: "Photo remplacée." };
}

/** Supprime une photo, puis resserre les emplacements (la principale reste toujours en 0). */
export async function deleteProductImage(imageId: string): Promise<ImageServiceResult> {
  const image = await prisma.productImage.findUnique({ where: { id: imageId } });
  if (!image) return NOT_FOUND;
  const deleted = await prisma.$transaction(async (tx) => {
    // Supprimée seulement si elle n'a pas changé entre-temps ; déjà supprimée (double clic, autre onglet) : rien.
    const { count } = await tx.productImage.deleteMany({ where: { id: imageId, storageKey: image.storageKey } });
    if (count !== 1) return false;
    // Décalage dans l'ordre croissant : chaque emplacement cible vient d'être libéré.
    const after = await tx.productImage.findMany({
      where: { productId: image.productId, position: { gt: image.position } },
      orderBy: { position: "asc" },
    });
    for (const next of after) {
      await tx.productImage.update({ where: { id: next.id }, data: { position: next.position - 1 } });
    }
    return true;
  });
  if (!deleted) return CHANGED;
  await deleteFilesQuietly([image.storageKey, image.originalStorageKey]);
  return {
    ok: true,
    message: image.position === 0 ? "Photo supprimée. La suivante devient la photo principale." : "Photo supprimée.",
  };
}

/**
 * Échange le CONTENU de deux emplacements (et non leurs positions) : la base interdit deux
 * photos au même emplacement et les positions hors 0–2, donc pas de position « temporaire ».
 */
async function swapWithPosition(imageId: string, targetPosition: number): Promise<ImageServiceResult | null> {
  return prisma.$transaction(async (tx) => {
    const a = await tx.productImage.findUnique({ where: { id: imageId } });
    if (!a) return NOT_FOUND;
    const b = await tx.productImage.findUnique({ where: { productId_position: { productId: a.productId, position: targetPosition } } });
    if (!b) return { ok: false, message: "Déplacement impossible." };
    const content = (i: typeof a) => ({
      storageKey: i.storageKey,
      originalStorageKey: i.originalStorageKey,
      source: i.source,
      width: i.width,
      height: i.height,
    });
    await tx.productImage.update({ where: { id: a.id }, data: content(b) });
    await tx.productImage.update({ where: { id: b.id }, data: content(a) });
    return null;
  });
}

export async function makePrimaryImage(imageId: string): Promise<ImageServiceResult> {
  const image = await prisma.productImage.findUnique({ where: { id: imageId }, select: { position: true } });
  if (!image) return NOT_FOUND;
  if (image.position === 0) return { ok: true, message: "C'est déjà la photo principale." };
  return (await swapWithPosition(imageId, 0)) ?? { ok: true, message: "Photo principale mise à jour." };
}

export async function moveImage(imageId: string, direction: "left" | "right"): Promise<ImageServiceResult> {
  const image = await prisma.productImage.findUnique({ where: { id: imageId }, select: { position: true } });
  if (!image) return NOT_FOUND;
  const target = image.position + (direction === "left" ? -1 : 1);
  if (target < 0 || target >= MAX_PRODUCT_IMAGES) return { ok: false, message: "Déplacement impossible." };
  return (await swapWithPosition(imageId, target)) ?? { ok: true, message: "Ordre des photos mis à jour." };
}

/**
 * Referme les trous dans les emplacements (0, 1, 2…) en gardant l'ordre : utile après la création avec l'IA,
 * si l'envoi d'une photo ajoutée à la main a échoué (sinon la photo principale pourrait manquer).
 */
export async function compactImagePositions(productId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const images = await tx.productImage.findMany({ where: { productId }, orderBy: { position: "asc" }, select: { id: true, position: true } });
    // Dans l'ordre croissant, chaque photo descend vers le 1er emplacement libre : jamais de conflit d'unicité,
    // et les positions restent entre 0 et 2 (contrainte CHECK de la base).
    for (const [index, image] of images.entries()) {
      if (image.position !== index) await tx.productImage.update({ where: { id: image.id }, data: { position: index } });
    }
  });
}

/** Clés des photos d'un produit (pour supprimer les fichiers quand le produit est supprimé). */
export async function productImageKeys(productId: string): Promise<string[]> {
  return (await prisma.productImage.findMany({ where: { productId }, select: { storageKey: true, originalStorageKey: true } }))
    .flatMap((i) => [i.storageKey, i.originalStorageKey])
    .filter((k): k is string => Boolean(k));
}

/** Photo fond blanc (studio) → retour à la photo d'origine, conservée lors de la création. */
export async function restoreOriginalImage(imageId: string): Promise<ImageServiceResult> {
  const image = await prisma.productImage.findUnique({ where: { id: imageId } });
  if (!image) return NOT_FOUND;
  if (!image.originalStorageKey) return { ok: true, message: "C'est déjà la photo d'origine." };
  // Dimensions (pour le ratio d'affichage) relues sur le fichier conservé.
  const original = await localStorage.read(`${image.originalStorageKey}-orig.webp`);
  // Fichiers de la photo d'origine introuvables : on garde la photo actuelle (sinon photo cassée sur le site).
  if (!original) return { ok: false, message: "La photo d'origine n'est plus disponible : la photo actuelle est conservée." };
  const meta = await sharp(original).metadata();
  const { count } = await prisma.productImage.updateMany({
    where: { id: imageId, storageKey: image.storageKey, originalStorageKey: image.originalStorageKey },
    data: {
      storageKey: image.originalStorageKey,
      originalStorageKey: null,
      source: "ORIGINAL",
      width: meta.width ?? image.width,
      height: meta.height ?? image.height,
    },
  });
  if (count !== 1) return CHANGED;
  await deleteFilesQuietly([image.storageKey]);
  return { ok: true, message: "Photo d'origine rétablie." };
}

/**
 * Pivote une photo enregistrée (90°, 180° ou 270° horaires). Les fichiers sont réécrits sous une nouvelle clé (cache
 * navigateur « immutable »). La photo d'origine conservée (fond blanc automatique) est pivotée elle aussi :
 * « Revenir à la photo d'origine » rend donc une photo dans le même sens.
 */
export async function rotateImage(imageId: string, rotation: Exclude<QuarterTurn, 0>): Promise<ImageServiceResult> {
  const image = await prisma.productImage.findUnique({ where: { id: imageId } });
  if (!image) return NOT_FOUND;
  const degrees = sharpAngle(rotation);
  const rotated = await rotateStoredImage(image.storageKey, "product", degrees, image.productId);
  if (!rotated.ok) return { ok: false, message: rotated.error };
  let original: ProcessedImage | null = null;
  if (image.originalStorageKey) {
    const result = await rotateStoredImage(image.originalStorageKey, "product", degrees, image.productId);
    if (!result.ok) {
      await deleteImageFiles(rotated.image.key, "product");
      return { ok: false, message: result.error };
    }
    original = result.image;
  }
  const swap = rotation !== 180;
  // Mise à jour seulement si la photo n'a pas changé entre-temps (autre onglet, remplacement).
  const { count } = await prisma.productImage.updateMany({
    where: { id: imageId, storageKey: image.storageKey, originalStorageKey: image.originalStorageKey },
    // Largeur / hauteur d'origine (inversées pour un quart de tour) : ratio exact conservé.
    data: {
      storageKey: rotated.image.key,
      originalStorageKey: original?.key ?? null,
      width: swap ? image.height : image.width,
      height: swap ? image.width : image.height,
    },
  });
  const obsolete = count === 1 ? [image.storageKey, image.originalStorageKey] : [rotated.image.key, original?.key];
  await Promise.all(obsolete.filter((k): k is string => Boolean(k)).map((k) => deleteImageFiles(k, "product")));
  if (count !== 1) return { ok: false, message: "La photo a été modifiée entre-temps. Réessayez." };
  return { ok: true, message: "Photo pivotée." };
}

/**
 * Rotations en attente du formulaire de modification, appliquées à l'enregistrement du produit.
 * Chaque rotation vise un FICHIER (clé de stockage) de CE produit : une photo remplacée ou supprimée entre-temps
 * est simplement ignorée. Renvoie le nombre de photos pivotées et les éventuels échecs.
 */
export async function applyPendingRotations(
  productId: string,
  rotations: Map<string, Exclude<QuarterTurn, 0>>,
): Promise<{ rotated: number; errors: string[] }> {
  if (rotations.size === 0) return { rotated: 0, errors: [] };
  const images = await prisma.productImage.findMany({
    where: { productId, storageKey: { in: [...rotations.keys()] } },
    select: { id: true, storageKey: true, position: true },
    orderBy: { position: "asc" },
  });
  let rotated = 0;
  const errors: string[] = [];
  for (const image of images) {
    const result = await rotateImage(image.id, rotations.get(image.storageKey)!);
    if (result.ok) rotated++;
    else errors.push(`photo ${image.position + 1} : ${result.message}`);
  }
  return { rotated, errors };
}
