// Téléchargement d'une image à partir d'une adresse collée par l'admin (ex. image de catégorie).
//
// Le SERVEUR va chercher l'image : il faut donc l'empêcher d'aller ailleurs que sur Internet
// (attaque « SSRF » : http://localhost:5432, http://192.168.1.1/admin, métadonnées du cloud…).
// Protections :
//   - http/https uniquement, ports 80/443, pas d'identifiants dans l'adresse ;
//   - l'adresse IP est vérifiée AU MOMENT DE LA CONNEXION (fonction lookup), à chaque redirection :
//     un nom de domaine qui pointe vers un réseau privé est refusé ;
//   - 3 redirections max, 15 s max, 8 Mo max (lecture interrompue au-delà).
// Le fichier obtenu passe ensuite par processImage() comme un envoi classique (vrai format vérifié,
// SVG refusé, métadonnées retirées, conversion WebP).
import "server-only";

import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { MAX_UPLOAD_BYTES } from "@/lib/media";

export type RemoteImageResult = { ok: true; file: File } | { ok: false; error: string };

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 15_000;
const MB = MAX_UPLOAD_BYTES / 1024 / 1024;

/** Plages non joignables depuis Internet (réseaux privés, boucle locale, réservées…). */
const BLOCKED = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) BLOCKED.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [
  ["::", 128], ["::1", 128], ["64:ff9b::", 96], ["2001:db8::", 32], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) BLOCKED.addSubnet(network, prefix, "ipv6");

/** true si l'adresse IP est publique (joignable sur Internet). Toute valeur douteuse → false. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !BLOCKED.check(address, "ipv4");
  if (family !== 6) return false;
  // IPv4 « déguisée » en IPv6 (::ffff:127.0.0.1) : on vérifie l'IPv4 ; forme hexadécimale refusée.
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]!);
  if (/^::ffff:/i.test(address)) return false;
  return !BLOCKED.check(address, "ipv6");
}

class RemoteError extends Error {}

/** Résolution DNS qui refuse les adresses privées : appelée par Node juste avant de se connecter. */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error, "", 4);
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new RemoteError("Adresse refusée : elle pointe vers un réseau privé, pas vers Internet."), "", 4);
    }
    if (options.all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, addresses);
    callback(null, addresses[0]!.address, addresses[0]!.family);
  });
};

/** Vérifie une adresse avant chaque requête (première adresse et chaque redirection). */
function checkUrl(url: URL): string | null {
  if (url.protocol !== "http:" && url.protocol !== "https:") return "Seules les adresses http:// ou https:// sont acceptées.";
  if (url.username || url.password) return "Adresse refusée (identifiants dans l'adresse).";
  if (url.port && url.port !== "80" && url.port !== "443") return "Adresse refusée (port inhabituel).";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // Adresse IP écrite directement : Node ne passe pas par lookup, on vérifie ici.
  if (isIP(host) && !isPublicAddress(host)) return "Adresse refusée : elle pointe vers un réseau privé, pas vers Internet.";
  return null;
}

type Response = { redirect: URL } | { data: Buffer };

function requestOnce(url: URL): Promise<Response> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.get(
      url,
      {
        lookup: safeLookup,
        headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", "User-Agent": "Mozilla/5.0 (compatible; CatalogueImageFetcher/1.0)" },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          try {
            resolve({ redirect: new URL(response.headers.location, url) });
          } catch {
            reject(new RemoteError("Le site redirige vers une adresse invalide."));
          }
          return;
        }
        if (status !== 200) {
          response.resume();
          return reject(new RemoteError(`Le site a refusé l'image (erreur ${status}).`));
        }
        const type = String(response.headers["content-type"] ?? "").toLowerCase();
        if (type && !type.startsWith("image/") && !type.startsWith("application/octet-stream")) {
          response.resume();
          return reject(
            new RemoteError("Cette adresse mène à une page web, pas à une image. Faites un clic droit sur l'image → « Copier l'adresse de l'image »."),
          );
        }
        const tooBig = new RemoteError(`Image trop lourde. Maximum : ${MB} Mo.`);
        if (Number(response.headers["content-length"] ?? 0) > MAX_UPLOAD_BYTES) {
          response.destroy();
          return reject(tooBig);
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_UPLOAD_BYTES) {
            response.destroy();
            reject(tooBig);
          } else chunks.push(chunk);
        });
        response.on("end", () => resolve({ data: Buffer.concat(chunks) }));
        response.on("error", reject);
      },
    );
    request.setTimeout(TIMEOUT_MS, () => request.destroy(new RemoteError("Le site met trop de temps à répondre.")));
    request.on("error", reject);
  });
}

/** Image collée sous forme « data:image/png;base64,… » (copiée depuis certains navigateurs). */
function fromDataUrl(value: string): RemoteImageResult {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(value);
  if (!match) return { ok: false, error: "Image collée illisible." };
  const data = Buffer.from(match[2]!, "base64");
  if (data.length > MAX_UPLOAD_BYTES) return { ok: false, error: `Image trop lourde. Maximum : ${MB} Mo.` };
  return { ok: true, file: new File([new Uint8Array(data)], "image-collee", { type: match[1] }) };
}

export async function downloadImage(rawUrl: string): Promise<RemoteImageResult> {
  const value = rawUrl.trim();
  if (value.startsWith("data:")) return fromDataUrl(value);

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: "Adresse invalide. Elle doit commencer par https://" };
  }
  try {
    for (let redirects = 0; ; redirects++) {
      const refused = checkUrl(url);
      if (refused) return { ok: false, error: refused };
      const response = await requestOnce(url);
      if ("data" in response) {
        if (response.data.length === 0) return { ok: false, error: "Le site a renvoyé une image vide." };
        return { ok: true, file: new File([new Uint8Array(response.data)], "image-distante") };
      }
      if (redirects >= MAX_REDIRECTS) return { ok: false, error: "Trop de redirections : utilisez l'adresse directe de l'image." };
      url = response.redirect;
    }
  } catch (error) {
    if (error instanceof RemoteError) return { ok: false, error: error.message };
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOTFOUND" || code === "EAI_AGAIN") return { ok: false, error: "Site introuvable. Vérifiez l'adresse." };
    console.error("[images] téléchargement impossible :", error);
    return { ok: false, error: "Impossible de télécharger cette image. Essayez de l'enregistrer puis de l'envoyer comme fichier." };
  }
}
