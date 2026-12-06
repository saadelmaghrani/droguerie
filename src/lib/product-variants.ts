// Variantes / tailles d'un produit (ex. vis « 4×40 mm », « 5×50 mm » ; pots « 1 L », « 5 L »).
// Facultatives : un produit sans variante fonctionne exactement comme avant.
//  - option : libellé commun facultatif (« Taille », « Dimensions », « Contenance ») ; « Taille » par défaut ;
//  - prix : celui de la variante, sinon celui du produit ; affiché seulement si le produit a « Afficher le prix »
//    (même règle que le prix du produit : jamais de prix masqué envoyé au navigateur) ;
//  - disponibilité : une variante épuisée reste visible (WhatsApp possible), mais ne peut pas être achetée en ligne.
// Logique pure (admin + site), testée par product-variants.test.ts.
import { parsePriceInput, publicPrice } from "./price";

export const VARIANTS_MAX = 30;
export const VARIANT_LABEL_MAX = 40;
export const VARIANT_OPTION_MAX = 30;
export const DEFAULT_VARIANT_OPTION = "Taille";

/** Variante saisie dans l'admin (id null = nouvelle). */
export type VariantInput = { id: string | null; label: string; price: number | null; inStock: boolean };
/** Ligne telle qu'éditée dans le formulaire (prix encore en texte). */
export type VariantDraft = { id: string | null; label: string; price: string; inStock: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (text: unknown, max: number) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max + 1);

/** Libellé de l'option : vide → null (« Taille » affiché par défaut). */
export function cleanVariantOption(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  const value = clean(raw, VARIANT_OPTION_MAX);
  if (value.length > VARIANT_OPTION_MAX) return { ok: false, error: `Nom de l'option : ${VARIANT_OPTION_MAX} caractères maximum.` };
  return { ok: true, value: value || null };
}

/**
 * Champ caché « variants » du formulaire (JSON de VariantDraft[]) → variantes validées, dans l'ordre affiché.
 * Lignes entièrement vides ignorées. Erreur (message en français) au premier problème.
 */
export function parseVariantsField(raw: string): { ok: true; variants: VariantInput[] } | { ok: false; error: string } {
  if (!raw.trim()) return { ok: true, variants: [] };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Variantes illisibles : rechargez la page." };
  }
  if (!Array.isArray(data)) return { ok: false, error: "Variantes illisibles : rechargez la page." };
  const rows = data.filter((r) => r && typeof r === "object" && (clean((r as VariantDraft).label, 1) || clean((r as VariantDraft).price, 1)));
  if (rows.length > VARIANTS_MAX) return { ok: false, error: `${VARIANTS_MAX} variantes au maximum.` };
  const variants: VariantInput[] = [];
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const r = row as Partial<VariantDraft>;
    const n = index + 1;
    const label = clean(r.label, VARIANT_LABEL_MAX);
    if (!label) return { ok: false, error: `Variante ${n} : saisissez la taille (ex. 4×40 mm).` };
    if (label.length > VARIANT_LABEL_MAX) return { ok: false, error: `Variante ${n} : ${VARIANT_LABEL_MAX} caractères maximum.` };
    const key = label.toLocaleLowerCase("fr");
    if (seen.has(key)) return { ok: false, error: `Variante « ${label} » en double.` };
    seen.add(key);
    const price = parsePriceInput(String(r.price ?? ""));
    if (!price.ok) return { ok: false, error: `Variante « ${label} » : ${price.error}` };
    const id = typeof r.id === "string" && UUID.test(r.id) ? r.id : null;
    variants.push({ id, label, price: price.value, inStock: r.inStock !== false });
  }
  return { ok: true, variants };
}

/** Prix public d'une variante : le sien, sinon celui du produit ; null si le prix n'est pas affiché. */
export function variantPublicPrice(variantPrice: { toString(): string } | number | null, product: { price: { toString(): string } | number | null; showPrice: boolean }): number | null {
  return publicPrice(variantPrice ?? product.price, product.showPrice);
}

/**
 * Prix de la carte catalogue : le plus bas des variantes (« À partir de ») s'ils diffèrent, sinon le prix commun.
 * Sans variante : prix du produit (comportement d'avant).
 * `inStock` (même ordre que les prix) : le prix le plus bas est pris parmi les variantes DISPONIBLES (on n'annonce pas
 * le prix d'une taille épuisée) ; toutes épuisées → parmi toutes.
 */
export function cardPrice(productPrice: number | null, variantPrices: (number | null)[], inStock?: boolean[]): { price: number | null; from: boolean } {
  if (variantPrices.length === 0) return { price: productPrice, from: false };
  const prices = variantPrices.filter((p): p is number => p !== null);
  if (prices.length === 0) return { price: null, from: false };
  const available = variantPrices.filter((p, i): p is number => p !== null && inStock?.[i] !== false);
  const min = Math.min(...(available.length ? available : prices));
  // « À partir de » dès que les prix diffèrent (ou que certaines variantes sont sur demande).
  return { price: min, from: prices.length < variantPrices.length || prices.some((p) => p !== min) };
}

/** « 3 tailles », « 2 contenances », « 4 dimensions » (option facultative, « Taille » par défaut). */
export function variantCountLabel(count: number, option: string | null): string {
  const word = (option?.trim() || DEFAULT_VARIANT_OPTION).toLocaleLowerCase("fr");
  return `${count} ${count > 1 && !/[sxz]$/.test(word) ? `${word}s` : word}`;
}

/** Ligne du message WhatsApp : « Taille : 4×40 mm ». */
export function variantMessage(option: string | null, label: string): string {
  return `${option?.trim() || DEFAULT_VARIANT_OPTION} : ${label}`;
}

/** Variante choisie par défaut sur la fiche : la 1re disponible, sinon la 1re. */
export function defaultVariantId(variants: { id: string; inStock: boolean }[]): string | null {
  return (variants.find((v) => v.inStock) ?? variants[0])?.id ?? null;
}
