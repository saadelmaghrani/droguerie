"use server";
// Actions serveur des photos produit. Points d'entrée publics : requireAdmin() en premier,
// AVANT de lire le fichier envoyé.

import { refresh } from "next/cache";
import { invalidateCatalogue } from "@/server/catalogue/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/dal";
import { processImage, readUploadedFile } from "@/server/media/images";
import { parseRotation } from "@/lib/image-rotation";
import { parseMontageStyles, type MontageStyle } from "@/lib/montages";
import { createMontages } from "./montage";
import { findProductBanner, rebuildProductBanner } from "@/server/media/product-banner";
import {
  addProductImage,
  compactImagePositions,
  countProductImages,
  deleteProductImage,
  makePrimaryImage,
  MAX_PRODUCT_IMAGES,
  moveImage,
  replaceProductImage,
  restoreOriginalImage,
  type ImageServiceResult,
} from "./images-service";

const uuid = z.uuid();
const INVALID: ImageServiceResult = { ok: false, message: "Requête invalide." };

export async function uploadProductImage(productId: string, formData: FormData): Promise<ImageServiceResult> {
  await requireAdmin();
  if (!uuid.safeParse(productId).success || !(formData instanceof FormData)) return INVALID;

  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) return { ok: false, message: "Ce produit n'existe plus." };
  // Vérification AVANT le traitement (coûteux) de l'image.
  if ((await countProductImages(productId)) >= MAX_PRODUCT_IMAGES) {
    return { ok: false, message: `Ce produit a déjà ${MAX_PRODUCT_IMAGES} photos. Supprimez-en une d'abord.` };
  }

  const upload = readUploadedFile(formData.get("file"));
  if (!upload.ok) return { ok: false, message: upload.error };
  // Mode manuel : photo enregistrée telle qu'envoyée (redressée selon l'EXIF, métadonnées retirées,
  // déclinée en WebP) — aucun détourage, aucun fond blanc, aucune IA. Rotation choisie dans le formulaire
  // de création (aperçu) appliquée ici, une seule fois, au moment de l'enregistrement.
  const processed = await processImage(upload.file, "product", productId, parseRotation(formData.get("rotation")) ?? 0);
  if (!processed.ok) return { ok: false, message: processed.error };

  // Montage (produit d'origine détouré sur un décor) : même origine que le fond blanc automatique.
  const source = formData.get("montage") === "1" ? ("AI_STUDIO" as const) : undefined;
  const result = await addProductImage(productId, { ...processed.image, source });
  if (result.ok) {
    refresh();
    invalidateCatalogue();
  }
  return result;
}

export async function replaceProductImageFile(imageId: string, formData: FormData): Promise<ImageServiceResult> {
  await requireAdmin();
  if (!uuid.safeParse(imageId).success || !(formData instanceof FormData)) return INVALID;
  const image = await prisma.productImage.findUnique({ where: { id: imageId }, select: { productId: true } });
  if (!image) return { ok: false, message: "Cette photo n'existe plus." };

  const upload = readUploadedFile(formData.get("file"));
  if (!upload.ok) return { ok: false, message: upload.error };
  const processed = await processImage(upload.file, "product", image.productId);
  if (!processed.ok) return { ok: false, message: processed.error };

  const result = await replaceProductImage(imageId, processed.image);
  if (result.ok) {
    refresh();
    invalidateCatalogue();
  }
  return result;
}

async function run(imageId: unknown, operation: (id: string) => Promise<ImageServiceResult>): Promise<ImageServiceResult> {
  await requireAdmin();
  const parsed = uuid.safeParse(imageId);
  if (!parsed.success) return INVALID;
  const result = await operation(parsed.data);
  if (result.ok) {
    refresh();
    invalidateCatalogue();
  }
  return result;
}

/** Après la création avec l'IA + photos ajoutées à la main : referme un éventuel trou (envoi échoué). */
export async function compactProductImages(productId: string): Promise<void> {
  await requireAdmin();
  if (!uuid.safeParse(productId).success) return;
  await compactImagePositions(productId);
  invalidateCatalogue();
}

export async function removeProductImage(imageId: string): Promise<ImageServiceResult> {
  return run(imageId, deleteProductImage);
}

export async function setPrimaryProductImage(imageId: string): Promise<ImageServiceResult> {
  return run(imageId, makePrimaryImage);
}

export async function moveProductImage(imageId: string, direction: "left" | "right"): Promise<ImageServiceResult> {
  return run(imageId, (id) => (direction === "left" || direction === "right" ? moveImage(id, direction) : Promise.resolve(INVALID)));
}

export async function restoreOriginalProductImage(imageId: string): Promise<ImageServiceResult> {
  await requireAdmin();
  if (!uuid.safeParse(imageId).success) return INVALID;
  const result = await restoreOriginalImage(imageId);
  if (result.ok) {
    refresh();
    invalidateCatalogue();
  }
  return result;
}


export type MontagesActionResult =
  | { ok: true; montages: { style: MontageStyle; label: string; base64: string }[] }
  | { ok: false; message: string };

/**
 * Montages « produit d'origine » (studio, table en bois) à partir d'une photo choisie dans la section Photos.
 * Gratuit, local, sans IA générative. Rien n'est enregistré : les images (WebP) reviennent au navigateur et
 * rejoignent les photos du formulaire. `file` : photo source ; `rotation` : sa rotation en attente ;
 * `styles` : décors ; `name` : nom du produit saisi (lot / pack ou exemplaire unique).
 */
export async function createProductMontages(formData: FormData): Promise<MontagesActionResult> {
  await requireAdmin();
  if (!(formData instanceof FormData)) return { ok: false, message: "Requête invalide." };
  const upload = readUploadedFile(formData.get("file"));
  if (!upload.ok) return { ok: false, message: upload.error };
  const styles = parseMontageStyles(formData.getAll("styles"));
  const name = String(formData.get("name") ?? "").slice(0, 120);
  const result = await createMontages(Buffer.from(await upload.file.arrayBuffer()), styles, parseRotation(formData.get("rotation")) ?? 0, name);
  if (!result.ok) return result;
  return { ok: true, montages: result.montages.map((m) => ({ style: m.style, label: m.label, base64: m.webp.toString("base64") })) };
}

export type ProductBannerActionResult =
  | { ok: true; message: string; banner: { url: string; format: "gif" | "webp" } }
  | { ok: false; message: string };

/**
 * Bannière animée (GIF 960 × 480) du produit, SANS IA : fondu entre ses photos RÉELLES enregistrées (2 ou 3, ordre de
 * la fiche ; les mises en scène générées par l'IA sont exclues). Aucun appel IA, aucun coût. Remplace la précédente.
 */
export async function createProductBannerAction(productId: string): Promise<ProductBannerActionResult> {
  await requireAdmin();
  if (!uuid.safeParse(productId).success) return { ok: false, message: "Requête invalide." };
  const images = await prisma.productImage.findMany({
    where: { productId },
    select: { storageKey: true, position: true, source: true },
    orderBy: { position: "asc" },
  });
  if (images.length === 0) return { ok: false, message: "Ce produit n'a pas encore de photo enregistrée." };
  const result = await rebuildProductBanner(images);
  if (!result.ok) return result;
  refresh();
  const found = await findProductBanner(images.map((image) => image.storageKey)); // adresse versionnée (?v=)
  return {
    ok: true,
    message: result.banner.format === "gif" ? "Bannière animée créée à partir de vos photos." : "Bannière fixe créée (l'animation n'a pas pu être encodée).",
    banner: found ?? { url: result.banner.url, format: result.banner.format },
  };
}
