// Bannière ANIMÉE (GIF) d'un produit créé avec l'IA : en boucle, la photo fond blanc (ou d'origine) puis la photo IA,
// enchaînées par un FONDU AU BLANC (jamais deux cadrages superposés), centrées sur un bandeau blanc 2:1.
// Légère : peu d'images, palette réduite, pas de tramage, compression entre images ; sans texte.
//   - rangée dans le dossier des photos du brouillon : products/<dossier>/banner.gif — retrouvée depuis les photos du
//     produit, aucune colonne en base ;
//   - encodage GIF impossible (bibliothèque, mémoire…) → repli propre : bannière FIXE en WebP (banner.webp, 1re vue) ;
//   - supprimée avec le brouillon abandonné ou le produit (removeProductBanners).
import "server-only";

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

const fileOf = (folder: string, format: "gif" | "webp") => `products/${folder}/banner.${format}`;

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
      if (await localStorage.read(fileOf(folder, format))) return { url: `/media/${fileOf(folder, format)}`, format };
    }
  }
  return null;
}

/** Supprime les bannières des dossiers de ces photos (produit supprimé, brouillon abandonné). Au mieux. */
export async function removeProductBanners(imageKeys: readonly string[]): Promise<void> {
  await Promise.all(
    foldersOf(imageKeys).flatMap((folder) => (["gif", "webp"] as const).map((format) => localStorage.remove(fileOf(folder, format)).catch(() => {}))),
  );
}

/** « products/<uuid>/<clé> » → « <uuid> » (dossiers distincts, format vérifié). */
function foldersOf(imageKeys: readonly string[]): string[] {
  const folders = imageKeys.flatMap((key) => /^products\/([0-9a-f-]{36})\/[0-9a-f]{32}$/.exec(key)?.[1] ?? []);
  return [...new Set(folders)];
}
