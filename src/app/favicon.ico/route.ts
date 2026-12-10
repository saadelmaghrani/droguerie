// GET /favicon.ico — icône de l'onglet, suit les Paramètres (Identité › Favicon) sans rebuild :
//   favicon enregistré → son PNG 32 × 32 ; sinon (ou fichier introuvable) → icône par défaut du site.
// Remplace l'ancien fichier src/app/favicon.ico (un fichier y serait PRIORITAIRE sur les icônes des Paramètres).
// Les pages déclarent aussi les adresses des PNG (src/lib/favicon.ts) : c'est ce que la plupart des navigateurs
// utilisent ; cette route sert les demandes directes, avec un cache court pour qu'un changement soit vite visible.
import { connection } from "next/server";
import { FAVICON_ROUTE_MAX_AGE } from "@/lib/favicon";
import { getPublicSettings } from "@/server/catalogue/queries";
import { DEFAULT_FAVICON_ICO, DEFAULT_FAVICON_VERSION } from "@/server/media/default-favicon";
import { localStorage } from "@/server/media/storage";

const headers = (type: string, length: number, etag: string) => ({
  "Content-Type": type,
  "Content-Length": String(length),
  "Cache-Control": `public, max-age=${FAVICON_ROUTE_MAX_AGE}, must-revalidate`,
  ETag: etag,
  "X-Content-Type-Options": "nosniff",
});

export async function GET(request: Request) {
  await connection(); // dépend des Paramètres : jamais figé au build
  const { faviconKey } = await getPublicSettings();
  const custom = faviconKey ? await localStorage.read(`${faviconKey}-32.png`) : null;
  // ETag = version du CONTENU servi : clé du favicon (unique par envoi) ou empreinte de l'icône par défaut.
  // (Une valeur fixe ferait répondre « inchangée » (304) à un navigateur qui garde une ancienne icône.)
  const etag = `"${custom ? faviconKey!.split("/").pop() : `defaut-${DEFAULT_FAVICON_VERSION}`}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": `public, max-age=${FAVICON_ROUTE_MAX_AGE}, must-revalidate` } });
  }
  if (custom) return new Response(new Uint8Array(custom), { headers: headers("image/png", custom.length, etag) });
  return new Response(new Uint8Array(DEFAULT_FAVICON_ICO), { headers: headers("image/x-icon", DEFAULT_FAVICON_ICO.length, etag) });
}
