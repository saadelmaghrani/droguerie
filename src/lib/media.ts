// Images : tailles générées et construction des URL (logique pure : serveur + navigateur).
//
// Chaque image est enregistrée sous une « clé » (ex. products/<id>/<aléatoire>) et déclinée
// en plusieurs fichiers WebP : <clé>-320.webp, <clé>-800.webp, …
// Les fichiers sont servis par la route /media/[...path].

export const IMAGE_PRESETS = {
  /** Photos produit : vignette (liste), moyenne (catalogue), grande (fiche). */
  product: { folder: "products", widths: [320, 800, 1600] as const, keepOriginal: true },
  /** Logo du magasin (transparence conservée). */
  logo: { folder: "settings/logo", widths: [128, 256, 512] as const, keepOriginal: false },
  /** Image de la bannière d'accueil. */
  hero: { folder: "settings/hero", widths: [800, 1600, 2400] as const, keepOriginal: false },
  /** Image personnalisée d'une catégorie (tuiles de l'accueil, aperçu admin). */
  category: { folder: "categories", widths: [320, 800] as const, keepOriginal: false },
} as const;

export type ImagePreset = keyof typeof IMAGE_PRESETS;

/** Taille maximale d'un fichier envoyé (voir aussi next.config.ts : bodySizeLimit). */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/avif,image/gif,image/tiff,image/heic,image/heif,.heic,.heif";
/**
 * Conversion HEIC → JPEG : plus grand côté limité (photos 48 Mpx des iPhone récents → JPEG sous les 8 Mo).
 * Le site n'en garde de toute façon que 2400 px (version « orig »).
 */
export const HEIC_CONVERT_MAX_SIDE = 4096;
/** Qualités JPEG essayées tour à tour pour qu'une photo HEIC convertie tienne dans MAX_UPLOAD_BYTES. */
export const HEIC_JPEG_QUALITIES = [0.92, 0.85, 0.75, 0.65] as const;

/** Première qualité dont le résultat tient dans la limite (sinon la dernière : le serveur expliquera le refus). */
export async function encodeWithinLimit<T extends { size: number }>(
  encode: (quality: number) => Promise<T | null>,
  limit = MAX_UPLOAD_BYTES,
): Promise<T | null> {
  let last: T | null = null;
  for (const quality of HEIC_JPEG_QUALITIES) {
    last = await encode(quality);
    if (!last || last.size <= limit) return last;
  }
  return last;
}

/**
 * Message unique (navigateur ET serveur) quand une photo HEIC ne peut être convertie ni par ce navigateur, ni par le
 * serveur : ce qui se passe, et deux solutions concrètes.
 */
export const HEIC_UNSUPPORTED_MESSAGE =
  "Format HEIC (iPhone) non pris en charge directement : ce navigateur ne sait pas le convertir et le serveur ne peut pas le lire. Ouvrez cette page dans Safari (conversion automatique en JPEG), ou réglez l'iPhone sur « Le plus compatible » (Réglages › Appareil photo › Formats) pour prendre vos photos en JPEG.";

/** Formats annoncés à l'admin (aides des zones d'envoi). */
export const ACCEPTED_FORMATS_LABEL = "JPEG, PNG, WebP, HEIC";

/**
 * Photo HEIC / HEIF (iPhone) : d'après le type, ou l'extension quand le navigateur ne donne pas de type
 * (Chrome / Windows envoient souvent un type vide pour .heic).
 */
export function isHeicFile(file: { name: string; type: string }): boolean {
  return /^image\/(heic|heif)(-sequence)?$/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}

/** Vérification rapide AVANT l'envoi (navigateur) ; le serveur revérifie le vrai contenu du fichier. null si accepté. */
export function checkImageFile(file: { name: string; type: string; size: number }): string | null {
  const isImage = (file.type.startsWith("image/") && file.type !== "image/svg+xml") || isHeicFile(file);
  if (!isImage) return `Ce fichier n'est pas une photo (${ACCEPTED_FORMATS_LABEL}).`;
  if (file.size > MAX_UPLOAD_BYTES) {
    return `Fichier trop lourd (${(file.size / 1024 / 1024).toFixed(1)} Mo). Maximum : ${MAX_UPLOAD_BYTES / 1024 / 1024} Mo.`;
  }
  return null;
}

export function mediaUrl(key: string, width: number | "orig"): string {
  return `/media/${key}-${width}.webp`;
}

/** Attribut srcset : le navigateur choisit la taille adaptée à l'écran. */
export function mediaSrcSet(key: string, preset: ImagePreset): string {
  return IMAGE_PRESETS[preset].widths.map((w) => `${mediaUrl(key, w)} ${w}w`).join(", ");
}

/**
 * Nom du fichier téléchargé depuis l'admin : « <slug-du-produit>-<n° de la photo>.webp » (ou l'extension du
 * fichier choisi, pour une photo pas encore enregistrée)
 * (slug nettoyé ; « photo » s'il est vide ou inutilisable).
 */
export function productImageFileName(slug: string, position: number, extension = "webp"): string {
  const base = slug
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return `${base || "photo"}-${position + 1}.${extension}`;
}
