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

/** Pixel à charger sur le site public : seulement s'il est activé ET valide, sinon null. */
export function activePixelId(enabled: boolean | null | undefined, id: string | null | undefined): string | null {
  if (!enabled) return null;
  const parsed = parsePixelId(id);
  return parsed.ok ? parsed.value : null;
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
