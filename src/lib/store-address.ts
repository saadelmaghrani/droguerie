// Adresse du magasin (Paramètres › Informations pratiques) : texte libre sur 1 à 4 lignes, affiché dans le pied de page.
// Logique pure, testée par store-address.test.ts.
import { openingHoursLines } from "./opening-hours";

export const ADDRESS_MAX = 200;
export const ADDRESS_MAX_LINES = 4;

/** Lignes non vides de l'adresse, espaces superflus retirés (même nettoyage que les horaires). */
export const addressLines = (text: string | null | undefined): string[] => openingHoursLines(text);

/** Message d'erreur, ou null si l'adresse est acceptée (vide compris). */
export function validateAddress(text: string): string | null {
  if (text.trim().length > ADDRESS_MAX) return `Adresse : ${ADDRESS_MAX} caractères maximum.`;
  if (addressLines(text).length > ADDRESS_MAX_LINES) return `Adresse : ${ADDRESS_MAX_LINES} lignes maximum.`;
  return null;
}
