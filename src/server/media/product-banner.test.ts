// Bannière animée d'un produit, SANS IA (photos réelles seulement) : GIF en boucle (fondu au blanc, jamais 2 cadrages superposés), léger,
// repli WebP si l'encodage échoue, retrouvée / supprimée depuis les photos. Stockage dans un dossier temporaire.
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it, vi } from "vitest";

const UPLOADS = await vi.hoisted(async () => {
  const [fs, os, nodePath] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "banner-test-"));
  process.env.UPLOAD_DIR = dir;
  return dir;
});
import { writeFileSync, mkdirSync } from "node:fs";
import { BANNER_HEIGHT, BANNER_MAX_BYTES, BANNER_WIDTH, bannerPhotoKeys, bannerTimeline, createProductBanner, encodeBannerGif, findProductBanner, rebuildProductBanner, removeProductBanners } from "./product-banner";
afterAll(() => rmSync(UPLOADS, { recursive: true, force: true }));

const FOLDER = "01a26000-0000-7000-8000-000000000001";
const key = (hex: string) => `products/${FOLDER}/${hex.padEnd(32, "0")}`;
/** Photo de test : produit coloré centré sur blanc (comme une photo fond blanc / IA). */
const photo = (color: string) =>
  sharp({ create: { width: 800, height: 800, channels: 3, background: "#ffffff" } })
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect x="250" y="150" width="300" height="500" rx="20" fill="${color}"/></svg>`) }])
    .webp()
    .toBuffer();

describe("animation", () => {
  it("vue tenue, fondu AU BLANC, vue suivante depuis le blanc : jamais deux vues mélangées ; boucle sans saut", () => {
    const t = bannerTimeline(2);
    expect(t).toHaveLength(14);
    expect(t[0]).toEqual({ view: 0, white: 0, delay: 1800 });
    expect(t.filter((f) => f.white === 0).map((f) => f.view)).toEqual([0, 1]); // chaque vue tenue une fois
    expect(Math.max(...t.map((f) => f.white))).toBeLessThan(1);
    expect(t.reduce((s, f) => s + f.delay, 0)).toBeLessThan(6000); // cycle court
  });

  it("GIF : 960 × 480, 14 images, boucle infinie, délais, poids sous le plafond", async () => {
    const views = await Promise.all(["#f97316", "#1d4ed8"].map(async (c) => {
      const fitted = await sharp(await photo(c)).resize(440, 440).png().toBuffer();
      return sharp({ create: { width: BANNER_WIDTH, height: BANNER_HEIGHT, channels: 3, background: "#fff" } }).composite([{ input: fitted, left: 260, top: 20 }]).removeAlpha().raw().toBuffer();
    }));
    const gif = await encodeBannerGif(views);
    const meta = await sharp(gif, { animated: true }).metadata();
    expect([meta.format, meta.width, meta.pageHeight, meta.pages, meta.loop]).toEqual(["gif", 960, 480, 14, 0]);
    expect(meta.delay?.[0]).toBe(1800);
    expect(gif.length).toBeLessThan(BANNER_MAX_BYTES);
  });
});

describe("création, repli, recherche, suppression", () => {
  it("2 photos → photos-banner.gif dans le dossier des photos, adresse /media", async () => {
    const banner = await createProductBanner(FOLDER, [await photo("#f97316"), await photo("#1d4ed8")]);
    expect(banner).toMatchObject({ key: `products/${FOLDER}/photos-banner.gif`, url: `/media/products/${FOLDER}/photos-banner.gif`, format: "gif", width: 960, height: 480 });
    expect(existsSync(path.join(UPLOADS, `products/${FOLDER}/photos-banner.gif`))).toBe(true);
  });

  it("encodage GIF impossible → repli propre : bannière FIXE en WebP (1re vue)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const banner = await createProductBanner(FOLDER, [await photo("#f97316"), await photo("#1d4ed8")], async () => {
      throw new Error("cgif indisponible");
    });
    expect(banner).toMatchObject({ format: "webp", url: `/media/products/${FOLDER}/photos-banner.webp` });
    expect((await sharp(path.join(UPLOADS, `products/${FOLDER}/photos-banner.webp`)).metadata()).width).toBe(960);
    expect(error).toHaveBeenCalled();
  });

  it("moins de 2 photos : pas de bannière", async () => {
    expect(await createProductBanner(FOLDER, [await photo("#f97316")])).toBeNull();
  });

  it("retrouvée depuis les photos du produit (GIF d'abord) ; clé étrangère ignorée ; supprimée avec elles", async () => {
    expect(await findProductBanner([key("a1"), "settings/logo/x", "products/../../.env"])).toEqual({ url: expect.stringMatching(new RegExp(`^/media/products/${FOLDER}/photos-banner\\.gif\\?v=[0-9a-f]{10}$`)), format: "gif" });
    await removeProductBanners([key("a1")]);
    expect(existsSync(path.join(UPLOADS, `products/${FOLDER}/photos-banner.gif`))).toBe(false);
    expect(existsSync(path.join(UPLOADS, `products/${FOLDER}/photos-banner.webp`))).toBe(false);
    expect(await findProductBanner([key("a1")])).toBeNull();
  });
});

describe("photos RÉELLES seulement (aucune photo générée par l'IA, aucun appel IA)", () => {
  const F2 = "01a26000-0000-7000-8000-000000000002";
  const k2 = (hex: string) => `products/${F2}/${hex.padEnd(32, "0")}`;
  const store = async (k: string, color: string) => {
    mkdirSync(path.join(UPLOADS, path.dirname(k)), { recursive: true });
    writeFileSync(path.join(UPLOADS, `${k}-800.webp`), await photo(color));
  };

  it("ordre de la fiche, mises en scène IA (AI_GENERATED) exclues, 3 photos au plus ; fond blanc et montages gardés", () => {
    expect(
      bannerPhotoKeys([
        { storageKey: "c", position: 2, source: "AI_STUDIO" },
        { storageKey: "ia", position: 1, source: "AI_GENERATED" },
        { storageKey: "a", position: 0, source: "ORIGINAL" },
        { storageKey: "d", position: 3, source: "ENHANCED" },
        { storageKey: "e", position: 4, source: "ORIGINAL" },
      ]),
    ).toEqual(["a", "c", "d"]);
  });

  it("moins de 2 photos réelles (1 réelle + 1 IA) : refus clair, rien créé", async () => {
    const result = await rebuildProductBanner([
      { storageKey: k2("b1"), position: 0, source: "ORIGINAL" },
      { storageKey: k2("b2"), position: 1, source: "AI_GENERATED" },
    ]);
    expect(result).toEqual({ ok: false, message: expect.stringMatching(/au moins 2 photos réelles/) });
    expect(existsSync(path.join(UPLOADS, `products/${F2}/photos-banner.gif`))).toBe(false);
  });

  it("2 photos réelles : GIF créé depuis ELLES (la photo IA n'est jamais lue) ; recréation = remplacement", async () => {
    await store(k2("c1"), "#f97316");
    await store(k2("c2"), "#1d4ed8");
    const read: number[] = [];
    const encode = async (views: readonly Buffer[]) => {
      read.push(views.length);
      return encodeBannerGif(views, 32);
    };
    const images = [
      { storageKey: k2("c1"), position: 0, source: "ORIGINAL" as const },
      { storageKey: k2("ia"), position: 1, source: "AI_GENERATED" as const }, // fichier absent : jamais lu
      { storageKey: k2("c2"), position: 2, source: "AI_STUDIO" as const },
    ];
    expect(await rebuildProductBanner(images, encode)).toMatchObject({ ok: true, banner: { format: "gif", url: `/media/products/${F2}/photos-banner.gif` } });
    expect(read).toEqual([2]);
    expect(await rebuildProductBanner(images, encode)).toMatchObject({ ok: true });
    expect(await findProductBanner([k2("c1")])).toEqual({ url: expect.stringMatching(new RegExp(`^/media/products/${F2}/photos-banner\\.gif\\?v=[0-9a-f]{10}$`)), format: "gif" });
  });

  it("ancienne bannière « photo IA » (banner.gif) : plus affichée, mais supprimée avec le produit", async () => {
    const F3 = "01a26000-0000-7000-8000-000000000003";
    mkdirSync(path.join(UPLOADS, `products/${F3}`), { recursive: true });
    writeFileSync(path.join(UPLOADS, `products/${F3}/banner.gif`), "GIF89a");
    const k3 = `products/${F3}/${"d1".padEnd(32, "0")}`;
    expect(await findProductBanner([k3])).toBeNull();
    await removeProductBanners([k3]);
    expect(existsSync(path.join(UPLOADS, `products/${F3}/banner.gif`))).toBe(false);
  });
});

