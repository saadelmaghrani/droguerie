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
export type DraftChoice = { order: DraftSlot[] };

/** Ordre nettoyé : emplacements disponibles seulement, sans doublon, 3 au maximum. */
export function normalizeOrder(order: readonly DraftSlot[], available: ReadonlySet<DraftSlot>): DraftSlot[] {
  const result: DraftSlot[] = [];
  for (const slot of order) {
    if (available.has(slot) && !result.includes(slot)) result.push(slot);
  }
  return result.slice(0, MAX_PRODUCT_PHOTOS);
}

/**
 * Ordre initial après génération : photo fond blanc (sinon la photo d'origine) en principale, puis les images
 * générées par l'IA, puis les montages locaux — directement dans les photos du produit, 3 au maximum.
 * L'admin réordonne ou retire ensuite directement dans « Photos du produit ».
 */
export function initialDraftOrder(main: "studio" | "original", ai: readonly DraftSlot[], montages: readonly DraftSlot[]): DraftSlot[] {
  return appendToOrder([main], [...ai, ...montages]);
}

/** Ajoute des photos en fin de liste, dans l'ordre donné (ordre de sélection), sans dépasser 3. */
export function appendToOrder(order: readonly DraftSlot[], added: readonly DraftSlot[]): DraftSlot[] {
  const result = [...order];
  for (const slot of added) {
    if (result.length >= MAX_PRODUCT_PHOTOS) break;
    if (!result.includes(slot)) result.push(slot);
  }
  return result;
}

/** Déplace une photo d'un cran (-1 : vers la gauche / avant ; +1 : vers la droite / après). */
export function moveInOrder(order: readonly DraftSlot[], slot: DraftSlot, step: -1 | 1): DraftSlot[] {
  const index = order.indexOf(slot);
  const target = index + step;
  if (index === -1 || target < 0 || target >= order.length) return [...order];
  const result = [...order];
  [result[index], result[target]] = [result[target]!, result[index]!];
  return result;
}

/** Passe une photo en 1re position (photo principale) ; les autres gardent leur ordre. */
export function makeMainInOrder(order: readonly DraftSlot[], slot: DraftSlot): DraftSlot[] {
  return order.includes(slot) ? [slot, ...order.filter((s) => s !== slot)] : [...order];
}
