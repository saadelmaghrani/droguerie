// « Accès client » du site public (en-tête + menu mobile) : le site n'a pas de compte client, l'accès des clients
// au magasin (prix, disponibilité, commandes) passe par WhatsApp. Numéro absent dans les Paramètres → rien
// d'affiché (aucun lien mort). Lien wa.me : compté comme un clic WhatsApp (statistiques, Pixel Meta « Lead »).
// Logique pure, testée par client-access.test.ts.
import { whatsappUrl } from "./phone";

export const CLIENT_ACCESS_LABEL = "Accès client";

export type ClientAccessLink = { href: string; label: string; ariaLabel: string };

export function clientAccessLink(settings: { storeName: string; defaultWhatsapp: string | null | undefined }): ClientAccessLink | null {
  const phone = settings.defaultWhatsapp?.trim();
  if (!phone) return null;
  return {
    href: whatsappUrl(phone, `Bonjour ${settings.storeName}, j'ai une question.`),
    label: CLIENT_ACCESS_LABEL,
    ariaLabel: `${CLIENT_ACCESS_LABEL} : écrire à ${settings.storeName} sur WhatsApp (nouvel onglet)`,
  };
}
