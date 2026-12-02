// Montages « produit d'origine » (section Photos de la fiche produit) : le produit est détouré et posé, pixels
// d'origine, sur un décor dessiné par le code (studio dégradé, table en bois). Gratuit, aucune IA générative.
// Logique pure (navigateur + serveur), testée par montages.test.ts. Rendu : src/server/products/montage.ts.

export const MONTAGE_STYLES = ["studio", "table"] as const;
export type MontageStyle = (typeof MONTAGE_STYLES)[number];

export const MONTAGE_LABELS: Record<MontageStyle, string> = {
  studio: "Studio dégradé avec reflet",
  table: "Sur une table en bois clair",
};

/** Décors demandés (FormData « styles ») : valeurs connues seulement, sans doublon, dans l'ordre STUDIO → TABLE. */
export function parseMontageStyles(values: readonly unknown[]): MontageStyle[] {
  return MONTAGE_STYLES.filter((style) => values.includes(style));
}

/** Décors réellement créés : ceux cochés, dans la limite des emplacements photo libres. */
export function montagesToCreate(selected: readonly MontageStyle[], room: number): MontageStyle[] {
  return MONTAGE_STYLES.filter((s) => selected.includes(s)).slice(0, Math.max(0, room));
}

/** Nom du fichier produit (affiché sous la photo avant l'enregistrement). */
export const montageFileName = (style: MontageStyle) => `montage-${style}.webp`;
