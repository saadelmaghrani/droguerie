// GET /media/<clé>-<taille>.webp — sert les images enregistrées (dossier UPLOAD_DIR).
// GET /media/settings/favicon/<clé>-<32|180|512>.png — favicon choisi dans les Paramètres (PNG : format d'icône universel).
// GET /media/icons/<hex>.svg — pictogrammes ajoutés par l'admin (SVG reconstruit à l'envoi, src/lib/svg-icon.ts) ;
// servis avec une politique de sécurité qui interdit tout script, même si le fichier est ouvert directement.
// En production, Caddy pourra servir ce dossier directement (plus rapide) ; cette route
// reste le comportement de référence et fonctionne partout.
import { connection } from "next/server";
import { localStorage } from "@/server/media/storage";

// Seuls les noms produits par le serveur sont acceptés : aucun « .. », aucune autre extension.
const ALLOWED = /^(products\/[0-9a-f-]{36}|settings\/(logo|hero)|categories)\/[0-9a-f]{32}-(\d{3,4}|orig)\.webp$/;
// Bannière animée d'un produit, SANS IA (product-banner.ts : photos réelles) : GIF, ou WebP fixe en repli.
// Les anciennes bannières « photo IA » (banner.gif) ne sont plus servies.
const BANNER = /^products\/[0-9a-f-]{36}\/photos-banner\.(gif|webp)$/;
const FAVICON = /^settings\/favicon\/[0-9a-f]{32}-(32|180|512)\.png$/;
const ICON = /^icons\/[0-9a-f]{32}\.svg$/;

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  await connection(); // lecture disque à chaque requête (jamais pendant le build)
  const file = (await params).path.join("/");
  const isIcon = ICON.test(file);
  const isFavicon = FAVICON.test(file);
  const banner = BANNER.exec(file)?.[1] as "gif" | "webp" | undefined;
  if (!ALLOWED.test(file) && !isIcon && !isFavicon && !banner) return new Response("Introuvable", { status: 404 });

  const data = await localStorage.read(file);
  if (!data) return new Response("Introuvable", { status: 404 });

  if (isIcon) {
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Content-Length": String(data.length),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        // Ouvert seul dans un onglet : aucun script, aucune ressource externe, document isolé.
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  }

  if (banner) {
    // Nom fixe (un par brouillon) : cache d'un jour, pas « immutable ».
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": banner === "gif" ? "image/gif" : "image/webp",
        "Content-Length": String(data.length),
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": isFavicon ? "image/png" : "image/webp",
      "Content-Length": String(data.length),
      // Une clé n'est jamais réutilisée : le fichier ne change jamais → cache d'un an.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
