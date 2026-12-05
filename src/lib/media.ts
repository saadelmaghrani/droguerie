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
/** Fichiers envoyés en UNE requête (« Enregistrer » des Paramètres) : sous bodySizeLimit (12 Mo) avec une marge. */
export const MAX_REQUEST_FILES_BYTES = 11 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/avif,image/gif,image/tiff";
/** Logo : mêmes formats + SVG (converti en image par le serveur, jamais servi tel quel). */
export const ACCEPTED_LOGO_TYPES = `${ACCEPTED_IMAGE_TYPES},image/svg+xml,.svg`;
/** Côté minimal accepté (pixels) : un logo est souvent petit et allongé (ex. 300 × 80). */
export const MIN_IMAGE_SIDE: Record<ImagePreset, number> = { product: 200, logo: 32, hero: 200, category: 200 };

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
