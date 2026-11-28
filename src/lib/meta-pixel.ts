// Meta (Facebook) Pixel : règles pures (serveur + navigateur), testées par meta-pixel.test.ts.

/**
 * Identifiant de Pixel : uniquement des chiffres (15 à 16 en pratique, toléré de 10 à 20).
 * Accepte un copier-coller avec espaces. Vide → null (pas de Pixel).
 */
export function parsePixelId(input: string | null | undefined): { ok: true; value: string | null } | { ok: false; error: string } {
  const value = (input ?? "").replace(/\s+/g, "");
  if (!value) return { ok: true, value: null };
  if (!/^\d{10,20}$/.test(value)) {
    return { ok: false, error: "Identifiant invalide : uniquement des chiffres (ex. 123456789012345), à copier depuis le Gestionnaire d'événements Meta." };
  }
  return { ok: true, value };
}

/** Nombre maximal de Pixels (agence, magasin, campagne…) et longueur maximale du libellé. */
export const MAX_META_PIXELS = 10;
export const PIXEL_LABEL_MAX = 40;

/** Un Pixel de la liste (colonne JSON `store_settings.meta_pixels`). */
export type MetaPixelEntry = { id: string; label: string; active: boolean };

/**
 * Lecture TOLÉRANTE de la liste enregistrée (JSON de la base) : entrées mal formées ignorées, identifiants
 * nettoyés. Ne lève jamais d'erreur (le site public ne doit pas tomber à cause d'un réglage).
 */
export function normalizePixelList(raw: unknown): MetaPixelEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_META_PIXELS).flatMap((row): MetaPixelEntry[] => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.replace(/\s+/g, "") : "";
    if (!id) return [];
    return [{ id, label: typeof r.label === "string" ? r.label.trim().slice(0, PIXEL_LABEL_MAX) : "", active: r.active !== false }];
  });
}

export type PixelListResult =
  | { ok: true; value: MetaPixelEntry[] }
  | { ok: false; error: string; rows: Record<number, string> };

/**
 * Validation STRICTE de la liste saisie dans l'admin (navigateur ET serveur) : identifiant obligatoire et valide
 * par ligne, pas de doublon, libellé ≤ PIXEL_LABEL_MAX, MAX_META_PIXELS au plus. `rows` : erreur de chaque ligne (index).
 */
export function validatePixelList(raw: unknown): PixelListResult {
  if (!Array.isArray(raw)) return { ok: false, error: "Liste de Pixels invalide.", rows: {} };
  if (raw.length > MAX_META_PIXELS) return { ok: false, error: `${MAX_META_PIXELS} Pixels au maximum.`, rows: {} };
  const rows: Record<number, string> = {};
  const seen = new Set<string>();
  const value = raw.map((row, index): MetaPixelEntry => {
    const r = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    const parsed = parsePixelId(typeof r.id === "string" ? r.id : "");
    const label = typeof r.label === "string" ? r.label.trim() : "";
    const id = parsed.ok ? (parsed.value ?? "") : "";
    if (!parsed.ok) rows[index] = parsed.error;
    else if (!parsed.value) rows[index] = "Renseignez l'identifiant de ce Pixel, ou retirez-le.";
    else if (seen.has(parsed.value)) rows[index] = "Ce Pixel est déjà dans la liste.";
    else if (label.length > PIXEL_LABEL_MAX) rows[index] = `Libellé : ${PIXEL_LABEL_MAX} caractères maximum.`;
    if (id) seen.add(id);
    return { id, label, active: r.active !== false };
  });
  const count = Object.keys(rows).length;
  if (count > 0) return { ok: false, error: count > 1 ? `${count} Pixels sont à corriger.` : "Un Pixel est à corriger.", rows };
  return { ok: true, value };
}

/**
 * Pixels à charger sur le site public : interrupteur général activé, puis chaque Pixel actif et valide,
 * sans doublon, dans l'ordre de la liste. Liste vide → aucun script.
 */
export function activePixelIds(enabled: boolean | null | undefined, list: readonly MetaPixelEntry[]): string[] {
  if (!enabled) return [];
  const ids = list.flatMap((p) => {
    if (!p.active) return [];
    const parsed = parsePixelId(p.id);
    return parsed.ok && parsed.value ? [parsed.value] : [];
  });
  return [...new Set(ids)];
}

/** Produit affiché sur la fiche en cours (fourni par <PixelViewContent />), pour enrichir le « Lead » WhatsApp. */
export type PixelProduct = { path: string; id: string; name: string; category: string };

/**
 * Paramètres de l'événement « Lead » d'un clic WhatsApp : méthode et page, plus le produit si le clic a lieu
 * sur SA fiche (même chemin ; ailleurs — accueil, pied de page, autre page — le produit est ignoré).
 */
export function whatsappLeadParams(pathname: string, product: PixelProduct | null): Record<string, unknown> {
  const params: Record<string, unknown> = { method: "whatsapp", page: pathname };
  if (product && product.path === pathname) {
    Object.assign(params, { content_ids: [product.id], content_name: product.name, content_category: product.category, content_type: "product" });
  }
  return params;
}

/** Délai pendant lequel un 2e déclenchement sur le même lien est ignoré (double clic, toucher + clic). */
export const LEAD_DEBOUNCE_MS = 1000;

/** Garde-fou anti-doublon : `false` si le même lien a déjà déclenché un Lead il y a moins de LEAD_DEBOUNCE_MS. */
export function shouldTrackLead(last: { href: string; at: number } | null, href: string, now: number): boolean {
  return !last || last.href !== href || now - last.at >= LEAD_DEBOUNCE_MS;
}

/** Identifiant unique d'événement (paramètre `eventID` de Meta : dédoublonnage côté Meta). */
export function pixelEventId(prefix: string, random: () => string = () => crypto.randomUUID()): string {
  return `${prefix}-${random()}`;
}
