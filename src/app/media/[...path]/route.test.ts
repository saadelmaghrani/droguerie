// /media : PNG du favicon servis (tailles prévues seulement), avec le bon type ; tout autre .png refusé.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

const UPLOADS = await vi.hoisted(async () => {
  const [fs, os, nodePath] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "media-route-"));
  process.env.UPLOAD_DIR = dir;
  return dir;
});
vi.mock("next/server", () => ({ connection: async () => {} }));
import { GET } from "./route";
afterAll(() => rmSync(UPLOADS, { recursive: true, force: true }));

const HEX = "0123456789abcdef0123456789abcdef";
const put = (file: string) => {
  mkdirSync(path.dirname(path.join(UPLOADS, file)), { recursive: true });
  writeFileSync(path.join(UPLOADS, file), Buffer.from([1, 2, 3]));
};
const get = (file: string) => GET(new Request(`http://localhost/media/${file}`), { params: Promise.resolve({ path: file.split("/") }) });

describe("/media : favicon", () => {
  it("PNG 32 / 180 / 512 du favicon : servis en image/png, cache long (adresse propre à chaque envoi)", async () => {
    for (const size of [32, 180, 512]) {
      put(`settings/favicon/${HEX}-${size}.png`);
      const res = await get(`settings/favicon/${HEX}-${size}.png`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("cache-control")).toContain("immutable");
    }
  });

  it("autre taille, autre dossier ou chemin détourné : 404", async () => {
    put(`settings/favicon/${HEX}-64.png`);
    put(`settings/logo/${HEX}-32.png`);
    for (const file of [`settings/favicon/${HEX}-64.png`, `settings/logo/${HEX}-32.png`, `settings/favicon/../../.env`, `settings/favicon/${HEX}-32.webp`]) {
      expect((await get(file)).status).toBe(404);
    }
  });

  it("images WebP existantes : inchangées (image/webp)", async () => {
    put(`settings/logo/${HEX}-256.webp`);
    const res = await get(`settings/logo/${HEX}-256.webp`);
    expect(res.headers.get("content-type")).toBe("image/webp");
  });
});

describe("/media : bannière animée d'un produit", () => {
  it("photos-banner.gif / .webp du dossier d'un produit : servis (type exact, cache d'un jour) ; ancienne bannière IA et autre nom refusés", async () => {
    const dir = "products/01a26000-0000-7000-8000-000000000001";
    put(`${dir}/photos-banner.gif`);
    put(`${dir}/photos-banner.webp`);
    put(`${dir}/banner.gif`); // ancienne bannière « photo IA » : plus servie
    const gif = await get(`${dir}/photos-banner.gif`);
    expect([gif.status, gif.headers.get("content-type"), gif.headers.get("cache-control")]).toEqual([200, "image/gif", "public, max-age=86400"]);
    expect((await get(`${dir}/photos-banner.webp`)).headers.get("content-type")).toBe("image/webp");
    for (const bad of [`${dir}/banner.gif`, `${dir}/photos-banner.png`, `${dir}/autre.gif`, `products/x/photos-banner.gif`, `settings/logo/photos-banner.gif`]) expect((await get(bad)).status).toBe(404);
  });
});

