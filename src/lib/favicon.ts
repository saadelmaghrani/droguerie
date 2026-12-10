// Favicon (icône de l'onglet) : choisi dans Paramètres › Identité, sans rebuild ni modification du code.
//   - balises <link> des pages (metadata.icons) : adresses des PNG du favicon enregistré. La clé change à chaque
//     envoi → nouvelle adresse → le navigateur affiche la nouvelle icône dès la page suivante (aucun cache à vider) ;
//   - /favicon.ico (src/app/favicon.ico/route.ts) : demandé directement par certains navigateurs et outils ;
//     renvoie le favicon enregistré (PNG 32) ou l'icône par défaut, avec un cache court (5 min).
// Logique pure (testée par favicon.test.ts).
import type { Metadata } from "next";
import { faviconUrl } from "./media";

/** Durée de cache de /favicon.ico (secondes) : un changement est visible au plus tard après ce délai. */
export const FAVICON_ROUTE_MAX_AGE = 300;

/** Sans favicon choisi : /favicon.ico (icône par défaut ; suit aussi les Paramètres pour les demandes directes). */
export const DEFAULT_FAVICON_HREF = "/favicon.ico";

/**
 * `defaultVersion` : version (contenu) de l'icône par défaut, ajoutée en « ?v=… » → nouvelle adresse dès que
 * l'icône par défaut change (sinon le navigateur garde l'ancienne, ex. le « N » de Next.js).
 */
export function faviconIcons(faviconKey: string | null, defaultVersion?: string): NonNullable<Metadata["icons"]> {
  if (!faviconKey) return { icon: [{ url: defaultVersion ? `${DEFAULT_FAVICON_HREF}?v=${defaultVersion}` : DEFAULT_FAVICON_HREF, sizes: "any" }] };
  return {
    icon: [
      { url: faviconUrl(faviconKey, 32), sizes: "32x32", type: "image/png" },
      { url: faviconUrl(faviconKey, 512), sizes: "512x512", type: "image/png" },
    ],
    // Écran d'accueil iPhone / iPad.
    apple: [{ url: faviconUrl(faviconKey, 180), sizes: "180x180", type: "image/png" }],
  };
}
