// Modèle du message WhatsApp prérempli (bouton des fiches produit, barre mobile, page « Commander »).
// Logique pure (admin + site), testée par whatsapp-template.test.ts.
//
// Variables : {product_name} {variant} {reference} {price} {category} {product_url} {store_name}.
// {variant} (« Taille : 4×40 mm ») : vide pour un produit sans variante → ligne retirée (message identique à avant).
// Modèle personnalisé SANS {variant} : la ligne est ajoutée automatiquement sous celle du nom du produit.
// Nettoyage — aucune balise {…} brute dans le message final :
//   1. ligne dont TOUTES les variables sont vides (ex. « Référence : {reference} » sans référence) → ligne supprimée ;
//   2. variable vide au milieu d'une phrase → retirée avec la parenthèse qui l'entoure (« (réf. {reference}) ») ;
//   3. variable inconnue ou mal écrite → traitée comme vide.

import { formatPrice } from "./price";

export const WHATSAPP_VARIABLES = {
  product_name: "Nom du produit",
  variant: "Taille / variante choisie (retirée si aucune)",
  reference: "Référence (retirée si vide)",
  price: "Prix affiché, sinon « sur demande »",
  category: "Catégorie",
  product_url: "Lien de la fiche (si l'adresse du site est configurée)",
  store_name: "Nom du magasin",
} as const;
export type WhatsappVariable = keyof typeof WHATSAPP_VARIABLES;
export type WhatsappValues = Record<WhatsappVariable, string>;

/** Message par défaut = message historique du site (comportement de secours si aucun modèle n'est défini). */
export const DEFAULT_WHATSAPP_TEMPLATE = "Bonjour, je souhaite connaître le prix et la disponibilité de : {product_name} (réf. {reference})\n{variant}\n{product_url}";

export const WHATSAPP_TEMPLATE_MAX = 1000;

/** Valeurs des variables pour un produit : prix seulement s'il est affiché, sinon « sur demande ». */
export function productWhatsappValues(
  product: { name: string; reference: string | null; price: number | null; categoryName: string },
  productUrl: string | null,
  storeName: string,
  /** Variante choisie, déjà formulée (« Taille : 4×40 mm », voir variantMessage) ; absente = aucune. */
  variant = "",
): WhatsappValues {
  return {
    product_name: product.name,
    variant,
    reference: product.reference ?? "",
    price: product.price !== null ? formatPrice(product.price) : "sur demande",
    category: product.categoryName,
    product_url: productUrl ?? "",
    store_name: storeName,
  };
}

const VARIABLE = /\{([^{}\n]*)\}/g;

/** Variables inconnues utilisées dans un modèle (pour prévenir l'admin avant d'enregistrer). */
export function unknownVariables(template: string): string[] {
  return [...template.matchAll(VARIABLE)].map((m) => m[1]!).filter((name) => !(name in WHATSAPP_VARIABLES));
}

function valueOf(values: Partial<WhatsappValues>, name: string): string {
  return name in WHATSAPP_VARIABLES ? (values[name as WhatsappVariable] ?? "").trim() : "";
}

export function renderWhatsappTemplate(template: string | null | undefined, values: Partial<WhatsappValues>): string {
  const source = template?.trim() ? template : DEFAULT_WHATSAPP_TEMPLATE;
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  // Variante choisie, mais modèle personnalisé sans {variant} : ligne ajoutée sous le nom du produit (sinon en fin).
  if (valueOf(values, "variant") && !source.includes("{variant}")) {
    const at = lines.findIndex((l) => l.includes("{product_name}"));
    lines.splice(at === -1 ? lines.length : at + 1, 0, "{variant}");
  }
  const out: string[] = [];
  for (const line of lines) {
    const names = [...line.matchAll(VARIABLE)].map((m) => m[1]!);
    if (names.length > 0 && names.every((n) => !valueOf(values, n))) continue; // règle 1
    let text = line
      // règle 2 : « (réf. {reference}) » / « [ … ] » avec une variable vide → groupe entier retiré
      .replace(/\s*[([][^()[\]{}\n]*\{([^{}\n]*)\}[^()[\]{}\n]*[)\]]/g, (group, name: string) => (valueOf(values, name) ? group : ""))
      .replace(VARIABLE, (_, name: string) => valueOf(values, name));
    // Ponctuation et espaces orphelins laissés par une variable retirée (espace avant « : » conservé : typographie française).
    // Seulement sur une ligne dont une variable a été retirée : un « : » écrit volontairement en fin de ligne reste.
    if (names.some((n) => !valueOf(values, n))) {
      text = text.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([,.)])/g, "$1").replace(/[ \t]*[:,–-][ \t]*$/, "");
    }
    text = text.trimEnd();
    out.push(text);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
