// Traitement des images envoyées : validation du VRAI format, redressement, suppression des
// métadonnées (EXIF/GPS), génération des tailles en WebP.
import "server-only";

import { randomBytes } from "node:crypto";
import sharp, { type Metadata } from "sharp";
import { encodeWithinLimit, HEIC_CONVERT_MAX_SIDE, HEIC_UNSUPPORTED_MESSAGE, IMAGE_PRESETS, MAX_UPLOAD_BYTES, type ImagePreset } from "@/lib/media";
import { rotatedSize, sharpAngle, type QuarterTurn } from "@/lib/image-rotation";
import { localStorage } from "./storage";

/** Formats acceptés, d'après le contenu réel du fichier (pas son extension). SVG refusé (peut contenir du script). */
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "heif", "gif", "tiff"]);
/** Protection contre les « bombes » d'images (fichier léger mais immense une fois décodé). */
const MAX_INPUT_PIXELS = 50_000_000; // ~ 8 000 × 6 000

export type ProcessedImage = { key: string; width: number; height: number };
export type ImageResult = { ok: true; image: ProcessedImage } | { ok: false; error: string };

const MB = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} Mo`;

/**
 * Le serveur sait-il décoder les photos HEIC d'iPhone (compression HEVC) ? Dépend de la libvips de sharp : les
 * binaires précompilés n'ont que l'AV1 (AVIF) — sharp n'annonce alors que « .avif » pour le format heif.
 * Sans décodeur, les photos HEIC sont converties en JPEG dans le navigateur (Safari), sinon refusées avec un
 * message explicite (jamais une erreur générique).
 */
export function heicDecodingAvailable(): boolean {
  return (sharp.format.heif?.input as { fileSuffix?: string[] } | undefined)?.fileSuffix?.includes(".heic") ?? false;
}

export { HEIC_UNSUPPORTED_MESSAGE };

/** Photo HEIC/HEIF en HEVC que la libvips du serveur ne sait pas décoder → message explicite, sinon null. */
function heicError(metadata: Metadata): string | null {
  return metadata.format === "heif" && metadata.compression === "hevc" && !heicDecodingAvailable() ? HEIC_UNSUPPORTED_MESSAGE : null;
}

/** Vérifie la valeur reçue d'un formulaire : un vrai fichier, non vide, pas trop lourd. */
export function readUploadedFile(value: FormDataEntryValue | null): { ok: true; file: File } | { ok: false; error: string } {
  if (!(value instanceof File) || value.size === 0) return { ok: false, error: "Aucun fichier reçu." };
  if (value.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `Fichier trop lourd (${MB(value.size)}). Maximum : ${MB(MAX_UPLOAD_BYTES)}.` };
  }
  return { ok: true, file: value };
}

/** Clé de stockage unique et imprévisible : <dossier>/<sous-dossier>/<32 caractères hexadécimaux>. */
function newKey(preset: ImagePreset, subfolder?: string): string {
  const folder = IMAGE_PRESETS[preset].folder + (subfolder ? `/${subfolder}` : "");
  return `${folder}/${randomBytes(16).toString("hex")}`;
}

export function variantSuffixes(preset: ImagePreset): string[] {
  const { widths, keepOriginal } = IMAGE_PRESETS[preset];
  return [...widths.map(String), ...(keepOriginal ? ["orig"] : [])];
}

/** `rotation` : quart de tour choisi dans le formulaire avant l'enregistrement (appliqué après le redressement EXIF). */
export async function processImage(file: File, preset: ImagePreset, subfolder?: string, rotation: QuarterTurn = 0): Promise<ImageResult> {
  const input = Buffer.from(await file.arrayBuffer());

  let metadata: Metadata;
  try {
    // Lecture de l'EN-TÊTE uniquement (dimensions, format) : rien n'est décodé à ce stade,
    // la limite de pixels est donc vérifiée juste après, avec un message clair.
    metadata = await sharp(input, { limitInputPixels: false }).metadata();
  } catch {
    return { ok: false, error: "Ce fichier n'est pas une image lisible." };
  }
  if (!metadata.format || !ACCEPTED_FORMATS.has(metadata.format)) {
    return { ok: false, error: "Format non accepté. Utilisez une photo JPEG, PNG, WebP ou HEIC." };
  }
  const heic = heicError(metadata);
  if (heic) return { ok: false, error: heic };
  if (metadata.width * metadata.height > MAX_INPUT_PIXELS) {
    return { ok: false, error: "Image trop grande (plus de 50 millions de pixels). Réduisez sa taille avant de l'envoyer." };
  }
  if (!metadata.width || !metadata.height || metadata.width < 200 || metadata.height < 200) {
    return { ok: false, error: "Image trop petite (200 × 200 pixels minimum)." };
  }

  const key = newKey(preset, subfolder);
  const { widths, keepOriginal } = IMAGE_PRESETS[preset];
  const written: string[] = [];

  try {
    // L'orientation EXIF (photos de téléphone) est appliquée explicitement par autoOrient()
    // dans chaque chaîne ci-dessous. sharp n'écrit ensuite AUCUNE métadonnée en sortie
    // (ni EXIF, ni position GPS).
    const base = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false });
    // Dimensions APRÈS redressement (une photo portrait prise en paysage inverse largeur/hauteur).
    const { width, height } = rotatedSize(metadata.autoOrient.width, metadata.autoOrient.height, rotation);

    const targets: { suffix: string; width: number; quality: number }[] = [
      ...widths.map((w) => ({ suffix: String(w), width: w, quality: 80 })),
      ...(keepOriginal ? [{ suffix: "orig", width: 2400, quality: 90 }] : []),
    ];
    for (const target of targets) {
      const oriented = base.clone().autoOrient();
      if (rotation) oriented.rotate(sharpAngle(rotation));
      // Logo : marges unies retirées (sinon il paraît minuscule dans l'en-tête).
      if (preset === "logo") oriented.trim({ threshold: 20 });
      const data = await oriented
        .resize({ width: target.width, height: target.width, fit: "inside", withoutEnlargement: true })
        .webp({ quality: target.quality, effort: 4 })
        .toBuffer();
      const fileName = `${key}-${target.suffix}.webp`;
      await localStorage.write(fileName, data);
      written.push(target.suffix);
    }
    return { ok: true, image: { key, width, height } };
  } catch (error) {
    // Échec en cours de route (ex. HEIC iPhone non décodable) : on ne laisse aucun fichier orphelin.
    await localStorage.removeVariants(key, written);
    console.error("[images] traitement impossible :", error);
    const isHeic = metadata.format === "heif";
    return {
      ok: false,
      error: isHeic ? HEIC_UNSUPPORTED_MESSAGE : "Impossible de traiter cette image. Essayez avec une autre photo.",
    };
  }
}

/**
 * Photo de RÉFÉRENCE pour l'IA (dos, étiquette, détail du même produit) : mêmes vérifications qu'un envoi (vrai format,
 * taille, pixels), redressée selon l'EXIF, réduite, sans métadonnées — en MÉMOIRE seulement (jamais écrite sur le
 * disque : rien à nettoyer si la génération est abandonnée). `png` : 1536 px max (images IA) ; `webp` : 800 px (texte).
 */
export async function readReferenceImage(file: File): Promise<{ ok: true; png: Buffer; webp: Buffer } | { ok: false; error: string }> {
  const input = Buffer.from(await file.arrayBuffer());
  let metadata: Metadata;
  try {
    metadata = await sharp(input, { limitInputPixels: false }).metadata();
  } catch {
    return { ok: false, error: "Ce fichier n'est pas une image lisible." };
  }
  if (!metadata.format || !ACCEPTED_FORMATS.has(metadata.format)) return { ok: false, error: "Format non accepté. Utilisez une photo JPEG, PNG, WebP ou HEIC." };
  const heic = heicError(metadata);
  if (heic) return { ok: false, error: heic };
  if (metadata.width * metadata.height > MAX_INPUT_PIXELS) return { ok: false, error: "Image trop grande (plus de 50 millions de pixels)." };
  if (!metadata.width || !metadata.height || metadata.width < 200 || metadata.height < 200) return { ok: false, error: "Image trop petite (200 × 200 pixels minimum)." };
  try {
    const oriented = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
      .autoOrient()
      .resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    const webp = await sharp(oriented).resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    return { ok: true, png: oriented, webp };
  } catch {
    return { ok: false, error: metadata.format === "heif" ? HEIC_UNSUPPORTED_MESSAGE : "Impossible de lire cette photo." };
  }
}

/**
 * Photo HEIC / HEIF → JPEG (qualité 92), redressée selon son orientation, SANS métadonnées (ni EXIF ni GPS), en
 * mémoire. Utilisée quand le navigateur ne sait pas convertir lui-même (Chrome, Firefox) : l'aperçu, la rotation
 * et l'envoi travaillent ensuite sur un JPEG ordinaire. Message explicite si le serveur n'a pas le codec.
 */
export async function convertHeicToJpeg(file: File): Promise<{ ok: true; jpeg: Buffer } | { ok: false; error: string }> {
  const input = Buffer.from(await file.arrayBuffer());
  let metadata: Metadata;
  try {
    metadata = await sharp(input, { limitInputPixels: false }).metadata();
  } catch {
    return { ok: false, error: "Ce fichier n'est pas une image lisible." };
  }
  if (metadata.format !== "heif") return { ok: false, error: "Ce fichier n'est pas une photo HEIC." };
  const heic = heicError(metadata);
  if (heic) return { ok: false, error: heic };
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_INPUT_PIXELS) {
    return { ok: false, error: "Image trop grande (plus de 50 millions de pixels)." };
  }
  try {
    const oriented = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
      .autoOrient()
      .resize({ width: HEIC_CONVERT_MAX_SIDE, height: HEIC_CONVERT_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Qualité réduite si besoin pour rester sous la limite d'envoi (8 Mo), comme dans le navigateur.
    const encoded = await encodeWithinLimit(async (quality) => {
      const data = await sharp(oriented.data, { raw: oriented.info }).jpeg({ quality: Math.round(quality * 100), mozjpeg: true }).toBuffer();
      return { data, size: data.length };
    });
    return { ok: true, jpeg: encoded!.data };
  } catch (error) {
    console.error("[images] conversion HEIC impossible :", error);
    return { ok: false, error: HEIC_UNSUPPORTED_MESSAGE };
  }
}

export async function deleteImageFiles(key: string, preset: ImagePreset): Promise<void> {
  await localStorage.removeVariants(key, variantSuffixes(preset));
}

/** Rotation d'une image déjà enregistrée : 90 (horaire), -90 (anti-horaire) ou 180 degrés. */
export type RotationDegrees = 90 | -90 | 180;

/**
 * Toutes les tailles d'une image pivotée, encodées comme à l'envoi (WebP, aucune métadonnée en sortie).
 * Logique sans stockage (testée par images.test.ts) : le fichier source est la plus grande version conservée.
 */
export async function renderRotatedVariants(
  source: Buffer,
  degrees: RotationDegrees,
  preset: ImagePreset,
): Promise<{ variants: { suffix: string; data: Buffer }[]; width: number; height: number }> {
  const { widths, keepOriginal } = IMAGE_PRESETS[preset];
  // Rotation faite UNE fois (sans perte de netteté supplémentaire), puis chaque taille est réduite depuis ce résultat.
  const rotated = await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS }).rotate(degrees).toBuffer({ resolveWithObject: true });
  const targets = [
    ...widths.map((w) => ({ suffix: String(w), width: w, quality: 80 })),
    ...(keepOriginal ? [{ suffix: "orig", width: 2400, quality: 90 }] : []),
  ];
  const variants = await Promise.all(
    targets.map(async (t) => ({
      suffix: t.suffix,
      data: await sharp(rotated.data, { limitInputPixels: MAX_INPUT_PIXELS })
        .resize({ width: t.width, height: t.width, fit: "inside", withoutEnlargement: true })
        .webp({ quality: t.quality, effort: 4 })
        .toBuffer(),
    })),
  );
  return { variants, width: rotated.info.width, height: rotated.info.height };
}

/**
 * Pivote une image enregistrée : nouvelle clé (les fichiers /media sont mis en cache « immutable »),
 * l'ancienne reste intacte (à supprimer par l'appelant une fois la base à jour).
 */
export async function rotateStoredImage(key: string, preset: ImagePreset, degrees: RotationDegrees, subfolder?: string): Promise<ImageResult> {
  const { widths, keepOriginal } = IMAGE_PRESETS[preset];
  const source = await localStorage.read(`${key}-${keepOriginal ? "orig" : widths[widths.length - 1]}.webp`);
  if (!source) return { ok: false, error: "Fichier de la photo introuvable sur le serveur." };
  const newImageKey = newKey(preset, subfolder);
  const written: string[] = [];
  try {
    const { variants, width, height } = await renderRotatedVariants(source, degrees, preset);
    for (const v of variants) {
      await localStorage.write(`${newImageKey}-${v.suffix}.webp`, v.data);
      written.push(v.suffix);
    }
    return { ok: true, image: { key: newImageKey, width, height } };
  } catch (error) {
    await localStorage.removeVariants(newImageKey, written);
    console.error("[images] rotation impossible :", error);
    return { ok: false, error: "Impossible de faire pivoter cette photo. Réessayez." };
  }
}
