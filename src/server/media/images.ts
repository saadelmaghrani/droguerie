// Traitement des images envoyées : validation du VRAI format, redressement, suppression des
// métadonnées (EXIF/GPS), génération des tailles en WebP.
import "server-only";

import { randomBytes } from "node:crypto";
import sharp, { type Metadata, type Sharp } from "sharp";
import { IMAGE_PRESETS, MAX_UPLOAD_BYTES, MIN_IMAGE_SIDE, presetExtension, type ImagePreset } from "@/lib/media";
import { checkSvgLogo } from "@/lib/svg-logo";
import { rotatedSize, sharpAngle, type QuarterTurn } from "@/lib/image-rotation";
import { localStorage } from "./storage";

/** Formats acceptés, d'après le contenu réel du fichier (pas son extension). SVG : logo et favicon seulement (voir svgToPng). */
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "heif", "gif", "tiff"]);
/** Protection contre les « bombes » d'images (fichier léger mais immense une fois décodé). */
const MAX_INPUT_PIXELS = 50_000_000; // ~ 8 000 × 6 000

export type ProcessedImage = { key: string; width: number; height: number };
export type ImageResult = { ok: true; image: ProcessedImage } | { ok: false; error: string };

/** Logo SVG : rendu à cette largeur/hauteur (plus grand côté), au-dessus de la plus grande taille générée (512). */
const SVG_RENDER_SIZE = 1024;

/** Erreur d'écriture sur le disque (droits, disque plein, volume en lecture seule) : message dédié, pas « image illisible ». */
export function storageErrorMessage(error: unknown): string | null {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") {
    return "Enregistrement impossible : le dossier des images n'est pas accessible en écriture sur le serveur (UPLOAD_DIR).";
  }
  if (code === "ENOSPC" || code === "EDQUOT") return "Enregistrement impossible : le disque du serveur est plein.";
  return null;
}

/**
 * Logo SVG → PNG (transparence conservée), après le contrôle de sécurité (checkSvgLogo). Le rendu est fait à
 * 1024 px sur le plus grand côté pour rester net, quelle que soit la taille déclarée dans le fichier.
 */
async function svgToPng(input: Buffer, metadata: Metadata): Promise<{ ok: true; png: Buffer } | { ok: false; error: string }> {
  const check = checkSvgLogo(input.toString("utf8"));
  if (!check.ok) return check;
  const side = Math.max(metadata.width || 0, metadata.height || 0) || 100;
  const density = Math.min(2400, Math.max(72, Math.round((72 * SVG_RENDER_SIZE) / side)));
  try {
    const png = await sharp(input, { density, limitInputPixels: MAX_INPUT_PIXELS }).png().toBuffer();
    return { ok: true, png };
  } catch {
    return { ok: false, error: "Ce SVG n'a pas pu être lu. Exportez-le à nouveau ou envoyez un PNG." };
  }
}

/** Coin haut-gauche (après redressement) transparent ou presque blanc : marge « vide » qu'on peut retirer. */
async function hasPlainMargin(image: Sharp): Promise<boolean> {
  const [r, g, b, alpha] = await image.clone().autoOrient().extract({ left: 0, top: 0, width: 1, height: 1 }).ensureAlpha().raw().toBuffer();
  return alpha! < 16 || Math.min(r!, g!, b!) > 235;
}

const MB = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} Mo`;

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

/** Fin des noms de fichiers d'une image : « 320 », « orig »… (WebP) ; « 32.png »… pour le favicon (PNG). */
export function variantSuffixes(preset: ImagePreset): string[] {
  const { widths, keepOriginal } = IMAGE_PRESETS[preset];
  const ext = presetExtension(preset) === "png" ? ".png" : "";
  return [...widths.map((w) => `${w}${ext}`), ...(keepOriginal ? ["orig"] : [])];
}

/** Logo et favicon : SVG accepté (contrôlé puis converti), marges vides retirées. */
const isIconLike = (preset: ImagePreset) => preset === "logo" || preset === "favicon";

/** `rotation` : quart de tour choisi dans le formulaire avant l'enregistrement (appliqué après le redressement EXIF). */
export async function processImage(file: File, preset: ImagePreset, subfolder?: string, rotation: QuarterTurn = 0): Promise<ImageResult> {
  let input: Buffer = Buffer.from(await file.arrayBuffer());

  let metadata: Metadata;
  try {
    // Lecture de l'EN-TÊTE uniquement (dimensions, format) : rien n'est décodé à ce stade,
    // la limite de pixels est donc vérifiée juste après, avec un message clair.
    metadata = await sharp(input, { limitInputPixels: false }).metadata();
  } catch {
    return { ok: false, error: "Ce fichier n'est pas une image lisible." };
  }
  if (metadata.format === "svg" && isIconLike(preset)) {
    const rendered = await svgToPng(input, metadata);
    if (!rendered.ok) return rendered;
    input = rendered.png;
    metadata = await sharp(input).metadata();
  }
  if (!metadata.format || !ACCEPTED_FORMATS.has(metadata.format)) {
    return {
      ok: false,
      error:
        preset === "logo"
          ? "Format non accepté. Utilisez un logo PNG, JPEG, WebP ou SVG."
          : preset === "favicon"
            ? "Format non accepté. Utilisez une image PNG, JPEG, WebP ou SVG (les fichiers .ico ne sont pas acceptés : exportez en PNG)."
            : "Format non accepté. Utilisez une photo JPEG, PNG ou WebP.",
    };
  }
  if (metadata.width * metadata.height > MAX_INPUT_PIXELS) {
    return { ok: false, error: "Image trop grande (plus de 50 millions de pixels). Réduisez sa taille avant de l'envoyer." };
  }
  const minSide = MIN_IMAGE_SIDE[preset];
  if (!metadata.width || !metadata.height || metadata.width < minSide || metadata.height < minSide) {
    return { ok: false, error: `Image trop petite (${minSide} × ${minSide} pixels minimum).` };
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

    // Logo : marges retirées seulement si elles sont transparentes ou blanches (coin haut-gauche). Un logo sur
    // aplat de couleur (badge rouge, texte blanc) est gardé entier : sinon seul le texte resterait.
    // Favicon : idem, puis centré dans un CARRÉ transparent (une icône d'onglet est toujours carrée).
    const trimLogo = isIconLike(preset) && (await hasPlainMargin(base));
    const favicon = preset === "favicon";

    const targets: { suffix: string; width: number; quality: number }[] = [
      ...widths.map((w) => ({ suffix: String(w), width: w, quality: 80 })),
      ...(keepOriginal ? [{ suffix: "orig", width: 2400, quality: 90 }] : []),
    ];
    for (const target of targets) {
      const oriented = base.clone().autoOrient();
      if (rotation) oriented.rotate(sharpAngle(rotation));
      // Logo : marges vides retirées (sinon il paraît minuscule dans l'en-tête).
      if (trimLogo) oriented.trim({ threshold: 20 });
      const data = favicon
        ? await oriented
            .resize({ width: target.width, height: target.width, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .png({ compressionLevel: 9 })
            .toBuffer()
        : await oriented
            .resize({ width: target.width, height: target.width, fit: "inside", withoutEnlargement: true })
            .webp({ quality: target.quality, effort: 4 })
            .toBuffer();
      const suffix = favicon ? `${target.suffix}.png` : target.suffix;
      const fileName = favicon ? `${key}-${suffix}` : `${key}-${target.suffix}.webp`;
      await localStorage.write(fileName, data);
      written.push(suffix);
    }
    return { ok: true, image: { key, width, height } };
  } catch (error) {
    // Échec en cours de route (ex. HEIC iPhone non décodable) : on ne laisse aucun fichier orphelin
    // (nettoyage au mieux : un dossier non accessible en écriture ne doit pas masquer l'erreur d'origine).
    await localStorage.removeVariants(key, written).catch(() => {});
    console.error("[images] traitement impossible :", error);
    const isHeic = metadata.format === "heif" && metadata.compression === "hevc";
    return {
      ok: false,
      error: storageErrorMessage(error) ?? (isHeic
        ? "Format HEIC (iPhone) non pris en charge. Envoyez la photo en JPEG (iPhone : Réglages → Appareil photo → Formats → « Le plus compatible »)."
        : "Impossible de traiter cette image. Essayez avec une autre photo."),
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
  if (!metadata.format || !ACCEPTED_FORMATS.has(metadata.format)) return { ok: false, error: "Format non accepté. Utilisez une photo JPEG, PNG ou WebP." };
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
    const isHeic = metadata.format === "heif" && metadata.compression === "hevc";
    return { ok: false, error: isHeic ? "Format HEIC (iPhone) non pris en charge : envoyez la photo en JPEG." : "Impossible de lire cette photo." };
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
    // Nettoyage au mieux : il ne doit pas masquer l'erreur d'origine (ex. dossier non accessible en écriture).
    await localStorage.removeVariants(newImageKey, written).catch(() => {});
    console.error("[images] rotation impossible :", error);
    return { ok: false, error: storageErrorMessage(error) ?? "Impossible de faire pivoter cette photo. Réessayez." };
  }
}
