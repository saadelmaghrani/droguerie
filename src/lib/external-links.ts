// Validation des liens externes saisis dans les paramètres (réseaux sociaux, lien Google Maps de l'adresse).
// Logique pure : serveur (validation) + navigateur (aperçu).

export type LinkResult = { ok: true; value: string } | { ok: false; error: string };

function parseHttpsUrl(input: string): URL | null {
  try {
    const url = new URL(input.trim());
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export const SOCIAL_NETWORKS = {
  facebook: { label: "Facebook", hosts: ["facebook.com", "fb.com", "fb.me"] },
  instagram: { label: "Instagram", hosts: ["instagram.com"] },
  tiktok: { label: "TikTok", hosts: ["tiktok.com"] },
} as const;

export type SocialNetwork = keyof typeof SOCIAL_NETWORKS;

/** Lien de page sur un réseau social : https et domaine du réseau (ou sous-domaine : www., m.…). */
export function parseSocialUrl(network: SocialNetwork, input: string): LinkResult {
  const { label, hosts } = SOCIAL_NETWORKS[network];
  const raw = input.trim();
  // Saisie sans protocole (« facebook.com/ma-page ») : on ajoute https://.
  const url = parseHttpsUrl(/^https?:\/\//i.test(raw) ? raw.replace(/^http:/i, "https:") : `https://${raw}`);
  const hostOk = url && hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  if (!url || !hostOk || url.pathname === "/" || url.username || url.password) {
    return { ok: false, error: `Lien ${label} invalide (ex. https://www.${hosts[0]}/votre-page).` };
  }
  if (url.href.length > 300) return { ok: false, error: "Lien trop long." };
  return { ok: true, value: url.href };
}

const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/;

/**
 * Lien Google Maps de l'adresse du magasin : https, domaine Google (google.com, google.co.ma…, maps.google.*)
 * avec un chemin /maps, ou lien court de partage (maps.app.goo.gl, goo.gl/maps). Saisie sans « https:// » acceptée.
 */
export function parseMapsUrl(input: string): LinkResult {
  const raw = input.trim();
  const url = parseHttpsUrl(/^https?:\/\//i.test(raw) ? raw.replace(/^http:/i, "https:") : `https://${raw}`);
  const host = url?.hostname.toLowerCase() ?? "";
  const ok =
    url &&
    !url.username &&
    !url.password &&
    !url.port &&
    ((host === "maps.app.goo.gl" && url.pathname.length > 1) ||
      (host === "goo.gl" && url.pathname.startsWith("/maps")) ||
      (GOOGLE_HOST.test(host) && (host.startsWith("maps.") || url.pathname.startsWith("/maps"))));
  if (!ok) return { ok: false, error: "Lien Google Maps invalide : copiez le lien « Partager » de Google Maps (ex. https://maps.app.goo.gl/…)." };
  if (url.href.length > 600) return { ok: false, error: "Lien Google Maps trop long : utilisez le lien court de « Partager »." };
  return { ok: true, value: url.href };
}
