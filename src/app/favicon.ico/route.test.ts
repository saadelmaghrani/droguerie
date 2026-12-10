// GET /favicon.ico : suit les Paramètres — PNG 32 du favicon enregistré, sinon l'icône par défaut ; cache court.
// Paramètres simulés ; fichiers dans un dossier temporaire (jamais storage/).
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const UPLOADS = await vi.hoisted(async () => {
  const [fs, os, nodePath] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "favicon-route-"));
  process.env.UPLOAD_DIR = dir;
  return dir;
});
const settings = vi.hoisted(() => ({ faviconKey: null as string | null }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/server/catalogue/queries", () => ({ getPublicSettings: async () => ({ faviconKey: settings.faviconKey }) }));

import { DEFAULT_FAVICON_ICO, DEFAULT_FAVICON_VERSION } from "@/server/media/default-favicon";
import { GET } from "./route";
afterAll(() => rmSync(UPLOADS, { recursive: true, force: true }));

const KEY = "settings/favicon/0123456789abcdef0123456789abcdef";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const get = (headers: Record<string, string> = {}) => GET(new Request("http://localhost/favicon.ico", { headers }));

beforeEach(() => {
  settings.faviconKey = null;
  mkdirSync(path.join(UPLOADS, "settings", "favicon"), { recursive: true });
  writeFileSync(path.join(UPLOADS, `${KEY}-32.png`), PNG);
});

describe("/favicon.ico", () => {
  it("aucun favicon dans les Paramètres : icône par défaut (ICO)", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/x-icon");
    expect(Buffer.from(await res.arrayBuffer()).equals(DEFAULT_FAVICON_ICO)).toBe(true);
  });

  it("favicon enregistré : son PNG 32 × 32", async () => {
    settings.faviconKey = KEY;
    const res = await get();
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await res.arrayBuffer()).equals(PNG)).toBe(true);
  });

  it("cache court (5 min, revalidé) : un changement de favicon est vite visible", async () => {
    const res = await get();
    expect(res.headers.get("cache-control")).toBe("public, max-age=300, must-revalidate");
  });

  it("ETag propre au favicon : 304 si inchangé, nouveau contenu après un changement", async () => {
    settings.faviconKey = KEY;
    const etag = (await get()).headers.get("etag")!;
    expect((await get({ "if-none-match": etag })).status).toBe(304);
    settings.faviconKey = null; // retiré dans les Paramètres
    const after = await get({ "if-none-match": etag });
    expect(after.status).toBe(200);
    expect(after.headers.get("content-type")).toBe("image/x-icon");
  });

  it("navigateur qui garde l'ANCIENNE icône par défaut (ETag « defaut ») : nouvelle icône envoyée, pas de 304", async () => {
    const res = await get({ "if-none-match": '"defaut"' });
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(DEFAULT_FAVICON_ICO)).toBe(true);
    expect(res.headers.get("etag")).toBe(`"defaut-${DEFAULT_FAVICON_VERSION}"`);
  });

  it("fichier du favicon introuvable (supprimé à la main…) : icône par défaut, pas d'erreur", async () => {
    settings.faviconKey = "settings/favicon/ffffffffffffffffffffffffffffffff";
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/x-icon");
  });
});
