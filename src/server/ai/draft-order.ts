// Photos d'un brouillon IA (page « Nouveau produit ») : emplacements et ordre choisi par l'admin.
// Logique pure (navigateur + serveur), testée par draft-order.test.ts.

/** Photos supplémentaires générées : montages locaux (fidèles) et images IA. */
export const EXTRA_SLOTS = ["montage-studio", "montage-table", "ai-0", "ai-1"] as const;
export type ExtraSlot = (typeof EXTRA_SLOTS)[number];
/** Toutes les photos d'un brouillon : photo d'origine, fond blanc (détourage local), suppléments. */
export const DRAFT_SLOTS = ["original", "studio", ...EXTRA_SLOTS] as const;
export type DraftSlot = (typeof DRAFT_SLOTS)[number];
/** Images générées par l'IA (redessinées). */
export const AI_SLOTS = ["ai-0", "ai-1"] as const satisfies readonly ExtraSlot[];
export type AiSlot = (typeof AI_SLOTS)[number];

/** 3 photos maximum par produit. */
export const MAX_PRODUCT_PHOTOS = 3;

/**
 * Photos retenues pour le produit, DANS L'ORDRE choisi par l'admin : la 1re est la photo principale.
 * Si la photo d'origine n'en fait pas partie, elle est gardée en sauvegarde (non publiée) sur la principale,
 * pour « Revenir à la photo d'origine ».
 */
export type DraftChoice = {
  order: DraftOrderItem[];
  /**
   * Rotations choisies dans l'aperçu (quart de tour horaire) pour les photos générées retenues : appliquées aux
   * fichiers seulement au rattachement, après « Créer le produit » (rien n'est modifié avant).
   */
  rotations?: Partial<Record<DraftSlot, 90 | 180 | 270>>;
};

/**
 * Emplacement réservé à une photo ajoutée À LA MAIN par l'admin avant la création : le fichier est envoyé
 * juste après le rattachement des photos générées et vient remplir le 1er emplacement libre.
 */
export const UPLOAD_ITEM = "upload";
export type DraftOrderItem = DraftSlot | typeof UPLOAD_ITEM;

/** Ordre nettoyé : emplacements disponibles seulement (photos manuelles gardées), sans doublon, 3 au maximum. */
export function normalizeOrder(order: readonly DraftOrderItem[], available: ReadonlySet<DraftSlot>): DraftOrderItem[] {
  const result: DraftOrderItem[] = [];
  for (const item of order) {
    if (item === UPLOAD_ITEM) result.push(item);
    else if (available.has(item) && !result.includes(item)) result.push(item);
  }
  return result.slice(0, MAX_PRODUCT_PHOTOS);
}

/**
 * Ordre initial après génération :
 *  - au moins une image IA réussie → UNIQUEMENT les images IA (la 1re = principale), sans le fond blanc ;
 *  - sinon (pas d'option IA, ou échec) → fond blanc (sinon photo d'origine) en principale, puis les montages.
 * 3 au maximum. L'admin réordonne, retire ou ajoute ses propres photos dans « Photos du produit ».
 */
export function initialDraftOrder(main: "studio" | "original", ai: readonly DraftSlot[], montages: readonly DraftSlot[]): DraftSlot[] {
  return ai.length > 0 ? appendToOrder([], ai) : appendToOrder([main], montages);
}

/** Ajoute des photos en fin de liste, dans l'ordre donné, sans doublon ni dépasser 3. */
export function appendToOrder<T extends string>(order: readonly T[], added: readonly T[]): T[] {
  const result = [...order];
  for (const slot of added) {
    if (result.length >= MAX_PRODUCT_PHOTOS) break;
    if (!result.includes(slot)) result.push(slot);
  }
  return result;
}

/** Déplace une photo d'un cran (-1 : vers la gauche / avant ; +1 : vers la droite / après). */
export function moveInOrder<T extends string>(order: readonly T[], slot: T, step: -1 | 1): T[] {
  const index = order.indexOf(slot);
  const target = index + step;
  if (index === -1 || target < 0 || target >= order.length) return [...order];
  const result = [...order];
  [result[index], result[target]] = [result[target]!, result[index]!];
  return result;
}

/** Passe une photo en 1re position (photo principale) ; les autres gardent leur ordre. */
export function makeMainInOrder<T extends string>(order: readonly T[], slot: T): T[] {
  return order.includes(slot) ? [slot, ...order.filter((s) => s !== slot)] : [...order];
}

/* ─────────────── Photos supplémentaires : des VUES différentes, jamais un zoom de la même face ─────────────── */

/** Vue de l'image IA n°2 : l'autre face réelle d'une photo de référence, sinon un autre angle de prise de vue. */
export type SecondView = "reference" | "angle";
export const secondViewFor = (referenceCount: number): SecondView => (referenceCount > 0 ? "reference" : "angle");

/** Libellé d'une image IA (voir scenes-openai.ts). */
export function aiSceneLabel(background: "white" | "scene", index: 0 | 1, secondView: SecondView): string {
  if (index === 0) return background === "white" ? "Fond blanc · produit entier" : "Mise en scène · table en bois";
  return `${background === "white" ? "Fond blanc" : "Mise en scène"} · ${secondView === "reference" ? "autre face (photo 2)" : "autre angle"}`;
}

/**
 * Montages locaux (pixels réels) : le 2e utilise la 1re photo de RÉFÉRENCE détourée quand il y en a une (autre face
 * réelle du produit) plutôt que la même face sur un autre décor.
 */
export const montageSource = (montageIndex: number, referenceCount: number): "main" | "reference" =>
  montageIndex === 1 && referenceCount > 0 ? "reference" : "main";
