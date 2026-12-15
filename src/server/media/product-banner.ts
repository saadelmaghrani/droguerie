// Bannière ANIMÉE (GIF) d'un produit, SANS IA : en boucle, les PHOTOS RÉELLES du produit (2 ou 3, dans l'ordre de la
// fiche ; jamais une mise en scène générée par l'IA), enchaînées par un FONDU AU BLANC (jamais deux cadrages
// superposés), centrées sur un bandeau blanc 2:1. Créée À LA DEMANDE (bouton de la section Photos), aucun appel IA.
// Légère : peu d'images, palette réduite, pas de tramage, compression entre images ; sans texte.
//   - rangée dans le dossier des photos du produit : products/<dossier>/photos-banner.gif — retrouvée depuis les photos
//     du produit, aucune colonne en base ;
//   - encodage GIF impossible (bibliothèque, mémoire…) → repli propre : bannière FIXE en WebP (1re vue) ;
//   - supprimée avec le produit (removeProductBanners), remplacée à chaque nouvelle création.
//   - Anciennes bannières « photo IA » (banner.gif, créées par « Générer avec l'IA » jusqu'au 15/12/2026) : plus
//     affichées ; fichiers laissés en place, supprimés avec le produit.
import "server-only";

import { createHash } from "node:crypto";
import sharp from "sharp";
import { localStorage } from "./storage";

export const BANNER_WIDTH = 960;
export const BANNER_HEIGHT = 480;
/** Côté des photos dans le bandeau (carrées, centrées) : marge blanche autour. */
const PHOTO_SIDE = 440;
/** Images de transition (vers le blanc puis depuis le blanc) et durées (ms) : vues tenues 1,8 s, fondu ≈ 0,6 s. */
const FADE_STEPS = 3;
const HOLD_MS = 1800;
const FADE_MS = 90;
/** Poids visé : au-delà, nouvel encodage plus léger (palette réduite). */
export const BANNER_MAX_BYTES = 900 * 1024;

export type ProductBanner = { key: string; url: string; format: "gif" | "webp"; bytes: number; width: number; height: number };

const fileOf = (folder: string, format: "gif" | "webp") => `products/${folder}/photos-banner.${format}`;
/** Ancienne bannière « photo fond blanc + photo IA » : jamais affichée, seulement supprimée avec le produit. */
const legacyFileOf = (folder: string, format: "gif" | "webp") => `products/${folder}/banner.${format}`;

/** Photo du produit telle que la bannière la voit. */
export type BannerPhoto = { storageKey: string; position: number; source: "ORIGINAL" | "ENHANCED" | "AI_STUDIO" | "AI_GENERATED" };

/**
 * Photos RÉELLES utilisables (ordre de la fiche, 3 au plus) : toutes sauf les mises en scène générées par l'IA
 * (AI_GENERATED). Le fond blanc (détourage local, pixels d'origine) et les montages restent des photos réelles.
 */
export function bannerPhotoKeys(images: readonly BannerPhoto[]): string[] {
  return [...images]
    .sort((a, b) => a.position - b.position)
    .filter((image) => image.source !== "AI_GENERATED")
    .slice(0, 3)
    .map((image) => image.storageKey);
}

export type BannerBuildResult = { ok: true; banner: ProductBanner } | { ok: false; message: string };

/**
 * (Re)crée la bannière d'un produit à partir de ses photos réelles : remplace l'éventuelle bannière précédente.
 * Refus clair s'il y a moins de 2 photos réelles. `encode` : injectable pour les tests.
 */
export async function rebuildProductBanner(
  images: readonly BannerPhoto[],
  encode?: (views: readonly Buffer[], colours?: number) => Promise<Buffer>,
): Promise<BannerBuildResult> {
  const keys = bannerPhotoKeys(images);
  if (keys.length < 2) {
    return { ok: false, message: "Il faut au moins 2 photos réelles du produit (les photos générées par l'IA ne sont pas utilisées)." };
  }
  const folder = foldersOf(keys)[0];
  if (!folder) return { ok: false, message: "Photos du produit introuvables." };
  const photos = (await Promise.all(keys.map((key) => localStorage.read(`${key}-800.webp`)))).filter((p): p is Buffer => p !== null);
  if (photos.length < 2) return { ok: false, message: "Photos du produit illisibles : bannière non créée." };
  // Une seule bannière par produit : les précédentes (tous dossiers de ses photos) sont remplacées.
  await removeCurrentBanners(images.map((image) => image.storageKey));
  const banner = await createProductBanner(folder, photos, encode);
  return banner ? { ok: true, banner } : { ok: false, message: "Bannière non créée." };
}

/** Une vue du bandeau : photo contenue dans un carré centré, sur fond blanc pur (RVB brut). */
async function bannerView(photo: Buffer): Promise<Buffer> {
  const fitted = await sharp(photo)
    .resize(PHOTO_SIDE, PHOTO_SIDE, { fit: "contain", background: "#ffffff" })
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer();
  return sharp({ create: { width: BANNER_WIDTH, height: BANNER_HEIGHT, channels: 3, background: "#ffffff" } })
    .composite([{ input: fitted, left: (BANNER_WIDTH - PHOTO_SIDE) / 2, top: (BANNER_HEIGHT - PHOTO_SIDE) / 2 }])
    .removeAlpha()
    .raw()
    .toBuffer();
}

/** Mélange linéaire de deux vues (t de 0 à 1). */
function blend(a: Buffer, b: Buffer, t: number): Buffer {
  const out = Buffer.alloc(a.length);
  for (let i = 0; i < a.length; i++) out[i] = Math.round(a[i]! * (1 - t) + b[i]! * t);
  return out;
}

/**
 * Images et durées : vue tenue, puis fondu AU BLANC (la vue s'efface), puis la suivante apparaît depuis le blanc ;
 * boucle sans saut. `white` : part de blanc (0 = vue pleine, 1 = blanc).
 */
export function bannerTimeline(viewCount: number): { view: number; white: number; delay: number }[] {
  const frames: { view: number; white: number; delay: number }[] = [];
  for (let v = 0; v < viewCount; v++) {
    const next = (v + 1) % viewCount;
    frames.push({ view: v, white: 0, delay: HOLD_MS });
    for (let s = 1; s <= FADE_STEPS; s++) frames.push({ view: v, white: s / (FADE_STEPS + 1), delay: FADE_MS });
    for (let s = FADE_STEPS; s >= 1; s--) frames.push({ view: next, white: s / (FADE_STEPS + 1), delay: FADE_MS });
  }
  return frames;
}

const WHITE = Buffer.alloc(BANNER_WIDTH * BANNER_HEIGHT * 3, 255);

/** GIF animé (boucle infinie) à partir de 2 vues ou plus. `colours` : taille de la palette (poids). */
export async function encodeBannerGif(views: readonly Buffer[], colours = 128): Promise<Buffer> {
  const timeline = bannerTimeline(views.length);
  const frames = timeline.map((f) => (f.white === 0 ? views[f.view]! : blend(views[f.view]!, WHITE, f.white)));
  return sharp(Buffer.concat(frames), { raw: { width: BANNER_WIDTH, height: BANNER_HEIGHT * frames.length, channels: 3, pageHeight: BANNER_HEIGHT } })
    .gif({ loop: 0, delay: timeline.map((f) => f.delay), colours, dither: 0, effort: 10, interFrameMaxError: 8 })
    .toBuffer();
}

/**
 * Crée la bannière du produit à partir de 2 photos (ou plus) : GIF animé ; repli WebP fixe si l'encodage GIF échoue.
 * `folder` : dossier des photos (identifiant du brouillon). Renvoie null si moins de 2 photos lisibles.
 */
export async function createProductBanner(
  folder: string,
  photos: readonly Buffer[],
  encode: (views: readonly Buffer[], colours?: number) => Promise<Buffer> = encodeBannerGif,
): Promise<ProductBanner | null> {
  if (photos.length < 2) return null;
  const views = await Promise.all(photos.slice(0, 3).map(bannerView));
  try {
    let gif = await encode(views);
    if (gif.length > BANNER_MAX_BYTES) gif = await encode(views, 64); // trop lourd : palette réduite
    const key = fileOf(folder, "gif");
    await localStorage.write(key, gif);
    return { key, url: `/media/${key}`, format: "gif", bytes: gif.length, width: BANNER_WIDTH, height: BANNER_HEIGHT };
  } catch (error) {
    console.error("[bannière] GIF impossible, bannière fixe en WebP à la place :", error);
    const webp = await sharp(views[0]!, { raw: { width: BANNER_WIDTH, height: BANNER_HEIGHT, channels: 3 } }).webp({ quality: 82 }).toBuffer();
    const key = fileOf(folder, "webp");
    await localStorage.write(key, webp);
    return { key, url: `/media/${key}`, format: "webp", bytes: webp.length, width: BANNER_WIDTH, height: BANNER_HEIGHT };
  }
}

/** Dossiers des photos (« products/<dossier>/<clé> ») → bannière existante (GIF d'abord), ou null. */
export async function findProductBanner(imageKeys: readonly string[]): Promise<{ url: string; format: "gif" | "webp" } | null> {
  for (const folder of foldersOf(imageKeys)) {
    for (const format of ["gif", "webp"] as const) {
      const file = await localStorage.read(fileOf(folder, format));
      // ?v= : empreinte du contenu — une bannière recréée n'est jamais servie depuis le cache (1 jour) du navigateur.
      if (file) return { url: `/media/${fileOf(folder, format)}?v=${createHash("sha256").update(file).digest("hex").slice(0, 10)}`, format };
    }
  }
  return null;
}

/** Supprime les bannières (actuelles ET anciennes « photo IA ») des dossiers de ces photos (produit supprimé…). Au mieux. */
export async function removeProductBanners(imageKeys: readonly string[]): Promise<void> {
  await Promise.all(
    foldersOf(imageKeys).flatMap((folder) =>
      (["gif", "webp"] as const).flatMap((format) => [fileOf(folder, format), legacyFileOf(folder, format)].map((key) => localStorage.remove(key).catch(() => {}))),
    ),
  );
}

/** Supprime seulement les bannières ACTUELLES (avant d'en créer une nouvelle). */
async function removeCurrentBanners(imageKeys: readonly string[]): Promise<void> {
  await Promise.all(
    foldersOf(imageKeys).flatMap((folder) => (["gif", "webp"] as const).map((format) => localStorage.remove(fileOf(folder, format)).catch(() => {}))),
  );
}

/** « products/<uuid>/<clé> » → « <uuid> » (dossiers distincts, format vérifié). */
function foldersOf(imageKeys: readonly string[]): string[] {
  const folders = imageKeys.flatMap((key) => /^products\/([0-9a-f-]{36})\/[0-9a-f]{32}$/.exec(key)?.[1] ?? []);
  return [...new Set(folders)];
}
