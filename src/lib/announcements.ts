// Bandeau d'annonce : règles communes (validation côté serveur, aperçu côté navigateur). Logique pure, testée.
import { isHexColor } from "./color";

export const ANNOUNCEMENT_TEXT_MAX = 140;
export const ANNOUNCEMENT_LINK_MAX = 300;
export const ANNOUNCEMENT_MAX_COUNT = 10;
/** Délai entre deux messages (curseur de l'admin) : 2 à 15 secondes. Enregistré tel quel ; 0 = défilement automatique coupé. */
export const ANNOUNCEMENT_MIN_SECONDS = 2;
export const ANNOUNCEMENT_MAX_SECONDS = 15;
export const ANNOUNCEMENT_DEFAULT_SECONDS = 5;

export type AnnouncementInput = { id: string; text: string; linkUrl: string; isActive: boolean };

/**
 * Lien d'un message : vide → null ; adresse du site (« /produits ») ou https:// seulement.
 * (Jamais « javascript: », « data: », http:// non sécurisé, ni « // » qui mènerait vers un autre site.)
 */
export function parseAnnouncementLink(raw: string): { ok: true; url: string | null } | { ok: false } {
  const value = raw.trim();
  if (!value) return { ok: true, url: null };
  if (value.length > ANNOUNCEMENT_LINK_MAX) return { ok: false };
  if (/[\s\u0000-\u001f]/.test(value)) return { ok: false };
  if (value.startsWith("/")) return value.startsWith("//") || value.includes("\\") ? { ok: false } : { ok: true, url: value };
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.includes(".") ? { ok: true, url: url.toString() } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** 0 (manuel) ou un nombre entier de secondes entre 2 et 15 ; toute autre valeur → 5 s. */
export function normalizeRotation(value: unknown): number {
  const n = Number(value);
  if (n === 0) return 0;
  return Number.isInteger(n) && n >= ANNOUNCEMENT_MIN_SECONDS && n <= ANNOUNCEMENT_MAX_SECONDS ? n : ANNOUNCEMENT_DEFAULT_SECONDS;
}

export type AnnouncementValidation =
  | { ok: true; items: { id: string; text: string; linkUrl: string | null; isActive: boolean }[] }
  | { ok: false; message: string };

/** Valide la liste envoyée par l'admin (texte obligatoire, liens sûrs, 10 messages au plus). */
export function validateAnnouncements(list: readonly AnnouncementInput[]): AnnouncementValidation {
  if (list.length > ANNOUNCEMENT_MAX_COUNT) return { ok: false, message: `${ANNOUNCEMENT_MAX_COUNT} messages au maximum.` };
  const items: { id: string; text: string; linkUrl: string | null; isActive: boolean }[] = [];
  for (const [index, item] of list.entries()) {
    const label = `Message ${index + 1}`;
    const text = item.text.replace(/\s+/g, " ").trim();
    if (!text) return { ok: false, message: `${label} : le texte est obligatoire (ou supprimez le message).` };
    if (text.length > ANNOUNCEMENT_TEXT_MAX) return { ok: false, message: `${label} : ${ANNOUNCEMENT_TEXT_MAX} caractères maximum.` };
    const link = parseAnnouncementLink(item.linkUrl);
    if (!link.ok) return { ok: false, message: `${label} : lien invalide (adresse du site comme /produits, ou https://…).` };
    items.push({ id: item.id, text, linkUrl: link.url, isActive: item.isActive });
  }
  return { ok: true, items };
}

/** Couleur du bandeau : vide → null (= couleur du site) ; sinon #RRGGBB (mis en minuscules). */
export function parseAnnouncementColor(raw: unknown): { ok: true; color: string | null } | { ok: false; message: string } {
  const value = String(raw ?? "").trim();
  if (!value) return { ok: true, color: null };
  return isHexColor(value) ? { ok: true, color: value.toLowerCase() } : { ok: false, message: "Couleur invalide (format #RRGGBB, ou vide pour la couleur du site)." };
}
