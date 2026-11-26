// Prix des produits (dirhams). Logique pure : serveur + navigateur, testée par price.test.ts.
//
// Règle de visibilité : le prix n'existe pour le site public QUE si l'admin a coché « Afficher le prix »
// ET saisi un prix. Sinon la valeur n'est même pas envoyée au navigateur (publicPrice → null).

/** Plafond de saisie (colonne DECIMAL(10,2) : 99 999 999,99). */
export const PRICE_MAX = 9_999_999.99;

/**
 * Saisie de l'admin → nombre (2 décimales) ou null si vide.
 * Accepte « 1250 », « 1 250 », « 12,5 », « 12.50 », « 1.250,00 », « 99 DH ».
 */
export function parsePriceInput(raw: string): { ok: true; value: number | null } | { ok: false; error: string } {
  let text = raw.trim().replace(/\s*(dh|mad|dhs|dirhams?)\.?$/i, "").replace(/[\s  ']/g, "");
  if (!text) return { ok: true, value: null };
  // « 1.250,50 » (point = milliers, virgule = décimales) ou « 1,250.50 » (l'inverse) : le DERNIER séparateur est décimal.
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma !== -1 && lastDot !== -1) {
    const decimal = lastComma > lastDot ? "," : ".";
    text = text.replace(decimal === "," ? /\./g : /,/g, "").replace(",", ".");
  } else {
    text = text.replace(",", ".");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return { ok: false, error: "Prix invalide : chiffres uniquement, 2 décimales au plus (ex. 49,90)." };
  }
  const value = Math.round(Number(text) * 100) / 100;
  if (value <= 0) return { ok: false, error: "Le prix doit être supérieur à 0 (laissez vide pour « Prix sur demande »)." };
  if (value > PRICE_MAX) return { ok: false, error: "Prix trop élevé." };
  return { ok: true, value };
}

/** Valeur affichée dans le champ du formulaire (« 49,9 » → « 49,90 »). */
export function priceToInput(value: number | null): string {
  return value === null ? "" : value.toFixed(2).replace(".", ",").replace(/,00$/, "");
}

const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const decimals = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** « 1 250 DH », « 49,90 DH » (espace insécable avant DH : jamais seul en début de ligne). */
export function formatPrice(value: number): string {
  return `${Number.isInteger(value) ? integer.format(value) : decimals.format(value)} DH`;
}

/**
 * Mention « prix » des descriptions Google (catalogue, catégories) selon les produits visibles concernés :
 * aucun prix affiché → « Prix sur demande via WhatsApp » ; tous → « Prix affichés… » ; sinon les deux.
 */
export function priceMention(pricedCount: number, productCount: number): string {
  if (pricedCount <= 0) return "Prix sur demande via WhatsApp.";
  if (pricedCount >= productCount) return "Prix affichés, commande via WhatsApp.";
  return "Prix affichés ou sur demande via WhatsApp.";
}

/** Prix destiné au site public : seulement s'il est à afficher ET renseigné (> 0), sinon null. */
export function publicPrice(price: { toString(): string } | number | null | undefined, showPrice: boolean): number | null {
  if (!showPrice || price === null || price === undefined) return null;
  const value = Number(price.toString());
  return Number.isFinite(value) && value > 0 ? value : null;
}
