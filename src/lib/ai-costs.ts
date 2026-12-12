// Coûts IA affichés à l'admin AVANT de lancer la génération (ordres de grandeur, prix publics OpenAI).
// Le plafond du site (src/server/ai/budget.ts) utilise des estimations plus prudentes.
// Logique pure : serveur + navigateur. Testée par ai-costs.test.ts.

export const TYPICAL_COST_USD = {
  /** Nom + description par le petit modèle « vision » (photo 800 px + texte). */
  text: 0.001,
  /** Vérification web du nom et des caractéristiques (outil de recherche OpenAI) : ≈ une recherche par fiche. */
  webSearch: 0.01,
  /** Chaque photo de référence en plus, lue par le modèle texte (≈ 1 000 jetons d'image). */
  textPerExtraPhoto: 0.0002,
  /** Une mise en scène IA (OpenAI images.edit, qualité « medium »). */
  aiScene: 0.05,
  /** Chaque photo de référence en plus, envoyée avec CHAQUE mise en scène (jetons d'image en entrée). */
  aiScenePerExtraPhoto: 0.01,
} as const;

/** Photos du même produit fournies à l'IA : la 1re est traitée (fond blanc…), les autres servent de références. */
export const MAX_AI_PHOTOS = 4;
/** « Notes pour l'IA » : longueur maximale (ici et non dans product-text-prompt.ts : ce dernier charge zod). */
export const NOTES_MAX_LENGTH = 500;
/** Photo de référence après réduction dans le navigateur (≈ 0,5 Mo en temps normal). */
export const MAX_AI_REFERENCE_BYTES = 4 * 1024 * 1024;
/** Total des photos d'une génération : sous la limite des requêtes (12 Mo, next.config.ts) avec une marge. */
export const MAX_AI_TOTAL_BYTES = 11 * 1024 * 1024;

/**
 * Vérification AVANT l'envoi (navigateur) : message clair au lieu d'un envoi refusé sans explication.
 * `sizes` : taille de chaque photo envoyée, la principale en premier. null si tout est accepté.
 */
export function aiUploadSizeError(sizes: readonly number[]): string | null {
  const heavy = sizes.findIndex((size, i) => i > 0 && size > MAX_AI_REFERENCE_BYTES);
  if (heavy > 0) return `Photo ${heavy + 1} trop lourde (${(sizes[heavy]! / 1024 / 1024).toFixed(1)} Mo) : envoyez-la en JPEG (iPhone : format « Le plus compatible »).`;
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (total > MAX_AI_TOTAL_BYTES) return `Photos trop lourdes au total (${(total / 1024 / 1024).toFixed(1)} Mo, ${MAX_AI_TOTAL_BYTES / 1024 / 1024} Mo au maximum) : retirez une photo de référence ou réduisez la photo principale.`;
  return null;
}

/**
 * Fond des photos « Générées par l'IA ». Depuis le 02/12/2026 : TOUJOURS blanc pur #FFFFFF (plus de choix dans
 * l'admin). « scene » reste connu des consignes (scenes-openai.ts) mais n'est plus jamais demandé.
 */
export type SceneBackground = "white" | "scene";
export const DEFAULT_SCENE_BACKGROUND: SceneBackground = "white";
export const EXTRA_COUNTS = [0, 1, 2] as const;
export type ExtraCount = (typeof EXTRA_COUNTS)[number];

/**
 * Options de génération reçues du navigateur : nombre de photos IA (0 si absent), fond TOUJOURS blanc
 * (une ancienne valeur « sceneBackground » envoyée est ignorée). null si le nombre est invalide.
 */
export function parseDraftOptions(extraCount: unknown): { extraCount: ExtraCount; sceneBackground: SceneBackground } | null {
  const count = extraCount === null || extraCount === undefined || extraCount === "" ? 0 : Number(extraCount);
  return (EXTRA_COUNTS as readonly number[]).includes(count) ? { extraCount: count as ExtraCount, sceneBackground: DEFAULT_SCENE_BACKGROUND } : null;
}

/**
 * Coût estimé d'une génération : texte (si OpenAI est configuré) + photos IA éventuelles (`extraCount`). Chaque photo de
 * référence en plus (`photoCount` > 1) est lue par le modèle texte ET envoyée avec chaque mise en scène.
 */
export function estimateGenerationUsd(options: { extraCount: ExtraCount; openAiConfigured: boolean; photoCount?: number; webSearch?: boolean }): number {
  if (!options.openAiConfigured) return 0;
  const web = options.webSearch ? TYPICAL_COST_USD.webSearch : 0;
  const scenes = options.extraCount;
  const extraPhotos = Math.max(0, Math.min(options.photoCount ?? 1, MAX_AI_PHOTOS) - 1);
  return (
    TYPICAL_COST_USD.text +
    web +
    extraPhotos * TYPICAL_COST_USD.textPerExtraPhoto +
    scenes * (TYPICAL_COST_USD.aiScene + extraPhotos * TYPICAL_COST_USD.aiScenePerExtraPhoto)
  );
}

/** « gratuit », « ≈ 0,001 $ », « ≈ 0,10 $ » (2 chiffres significatifs au-delà d'un centime). */
export function formatUsd(amount: number): string {
  if (amount === 0) return "gratuit";
  const digits = amount < 0.01 ? 3 : 2;
  return `≈ ${amount.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`;
}
