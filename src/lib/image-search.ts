// Recherche par image : règles communes au navigateur et au serveur (logique pure, testée).

/** Taille maximale de l'image envoyée (le navigateur la réduit avant l'envoi : une photo de téléphone tient en ~200 Ko). */
export const IMAGE_SEARCH_MAX_BYTES = 5 * 1024 * 1024;
/** Nombre maximal de mots-clés retenus. */
export const IMAGE_SEARCH_MAX_KEYWORDS = 6;

/**
 * Nettoie la liste de mots-clés renvoyée par l'IA : texte seul, ≤ 40 caractères, sans doublon (accents et casse
 * ignorés), 6 au plus. Rien de ce que dit l'IA n'est utilisé tel quel dans une requête.
 */
export function cleanKeywords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const keyword = item.normalize("NFC").replace(/[^\p{L}\p{N}\s'’-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40).trim();
    if (keyword.length < 2) continue;
    const key = keyword.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(keyword);
    if (out.length >= IMAGE_SEARCH_MAX_KEYWORDS) break;
  }
  return out;
}
