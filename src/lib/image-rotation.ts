// Rotation des photos produit dans le formulaire (création et modification) : quart de tour EN ATTENTE,
// montré dans l'aperçu et appliqué aux fichiers seulement à l'enregistrement du produit.
// Logique pure (navigateur + serveur), testée par image-rotation.test.ts.

/** Rotation cumulée, sens horaire, en degrés. */
export type QuarterTurn = 0 | 90 | 180 | 270;

/** Quart de tour suivant : « right » = horaire, « left » = anti-horaire (4 clics = retour à 0). */
export function nextRotation(current: QuarterTurn, direction: "left" | "right"): QuarterTurn {
  return ((current + (direction === "right" ? 90 : 270)) % 360) as QuarterTurn;
}

/** Valeur reçue d'un formulaire / JSON → rotation valide, ou null. */
export function parseRotation(value: unknown): QuarterTurn | null {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return n === 0 || n === 90 || n === 180 || n === 270 ? n : null;
}

/** Largeur / hauteur après rotation (inversées pour un quart de tour impair). */
export function rotatedSize(width: number, height: number, rotation: QuarterTurn): { width: number; height: number } {
  return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height };
}

/** Angle pour sharp (horaire positif) : 270 → -90 (même résultat, chemin le plus court). */
export function sharpAngle(rotation: Exclude<QuarterTurn, 0>): 90 | 180 | -90 {
  return rotation === 270 ? -90 : rotation;
}

/** Nombre maximum de rotations en attente acceptées en une fois (3 photos par produit). */
export const MAX_PENDING_ROTATIONS = 3;

/**
 * Rotations en attente envoyées avec le formulaire de modification : { "<clé de stockage>": 90 | 180 | 270 }.
 * Clés de stockage seulement (pas d'identifiant d'emplacement : une photo déplacée garde sa rotation) ;
 * 0, valeurs invalides et excédent ignorés.
 */
export function parsePendingRotations(raw: unknown): Map<string, Exclude<QuarterTurn, 0>> {
  const result = new Map<string, Exclude<QuarterTurn, 0>>();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const rotation = parseRotation(value);
    if (!rotation || !/^products\/[0-9a-f-]{36}\/[0-9a-f]{32}$/.test(key)) continue;
    result.set(key, rotation);
    if (result.size >= MAX_PENDING_ROTATIONS) break;
  }
  return result;
}
