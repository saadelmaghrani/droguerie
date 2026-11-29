// Horaires d'ouverture (Paramètres › Informations pratiques) : texte libre, une ligne par plage.
// Affichés dans le pied de page du site public ; vide → bloc masqué. Logique pure, testée par opening-hours.test.ts.

export const OPENING_HOURS_MAX = 300;
export const OPENING_HOURS_MAX_LINES = 7;

export type OpeningHoursLine = { label: string; hours: string | null };

/** Lignes non vides, espaces superflus retirés. */
export function openingHoursLines(text: string | null | undefined): string[] {
  return (text ?? "")
    .split(/\r?\n|\r/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * « Lundi – Vendredi : 8h30 – 19h00 » → { label: "Lundi – Vendredi", hours: "8h30 – 19h00" }.
 * Coupure au premier « : » suivi d'un espace (« 8:30 » n'est donc jamais coupé) ; sinon ligne entière (« Dimanche fermé »).
 */
export function parseOpeningHours(text: string | null | undefined): OpeningHoursLine[] {
  return openingHoursLines(text)
    .slice(0, OPENING_HOURS_MAX_LINES)
    .map((line) => {
      const match = /^(.+?)\s*:\s+(.+)$/.exec(line);
      return match ? { label: match[1]!, hours: match[2]! } : { label: line, hours: null };
    });
}

/** Message d'erreur, ou null si le texte est accepté (vide compris). */
export function validateOpeningHours(text: string): string | null {
  if (text.trim().length > OPENING_HOURS_MAX) return `Horaires : ${OPENING_HOURS_MAX} caractères maximum.`;
  if (openingHoursLines(text).length > OPENING_HOURS_MAX_LINES) return `Horaires : ${OPENING_HOURS_MAX_LINES} lignes maximum.`;
  return null;
}
