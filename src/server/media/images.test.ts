import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it, vi } from "vitest";

// Dossier de stockage temporaire (lu par storage.ts à l'import) : les tests n'écrivent jamais dans storage/.
const UPLOADS = await vi.hoisted(async () => {
  const [fs, os, nodePath] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "img-test-"));
  process.env.UPLOAD_DIR = dir;
  return dir;
});
import { deleteImageFiles, processImage, readReferenceImage, renderRotatedVariants } from "./images";
afterAll(() => rmSync(UPLOADS, { recursive: true, force: true }));

// Image 600 × 300 : moitié gauche rouge, moitié droite bleue (pour vérifier le sens de rotation), avec EXIF.
async function landscape(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><rect width="300" height="300" fill="#ff0000"/><rect x="300" width="300" height="300" fill="#0000ff"/></svg>`;
  return sharp(Buffer.from(svg)).withExif({ IFD0: { Copyright: "secret" } }).webp({ quality: 95 }).toBuffer();
}
const pixel = async (data: Buffer, x: number, y: number) => {
  const { data: raw, info } = await sharp(data).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * 3;
  return [raw[i]!, raw[i + 1]!, raw[i + 2]!];
};
const isRed = ([r, g, b]: number[]) => r! > 200 && g! < 60 && b! < 60;
const isBlue = ([r, g, b]: number[]) => b! > 200 && r! < 60 && g! < 60;

describe("rotation d'une photo enregistrée", () => {
  it("90° horaire : largeur et hauteur inversées, la gauche passe en haut", async () => {
    const { variants, width, height } = await renderRotatedVariants(await landscape(), 90, "product");
    expect([width, height]).toEqual([300, 600]);
    const orig = variants.find((v) => v.suffix === "orig")!.data;
    const meta = await sharp(orig).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 300, 600]);
    expect(isRed(await pixel(orig, 150, 100))).toBe(true); // ancien côté gauche (rouge) → en haut
    expect(isBlue(await pixel(orig, 150, 500))).toBe(true);
  });
  it("90° anti-horaire : la gauche passe en bas", async () => {
    const { variants } = await renderRotatedVariants(await landscape(), -90, "product");
    const orig = variants.find((v) => v.suffix === "orig")!.data;
    expect(isBlue(await pixel(orig, 150, 100))).toBe(true);
    expect(isRed(await pixel(orig, 150, 500))).toBe(true);
  });
  it("génère toutes les tailles du préréglage, sans métadonnées, sans agrandir", async () => {
    const { variants } = await renderRotatedVariants(await landscape(), 90, "product");
    expect(variants.map((v) => v.suffix)).toEqual(["320", "800", "1600", "orig"]);
    for (const v of variants) {
      const meta = await sharp(v.data).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.height).toBeLessThanOrEqual(600);
    }
    expect((await sharp(variants[0]!.data).metadata()).height).toBe(320);
  });
  it("4 rotations de 90° → orientation d'origine", async () => {
    let data = await landscape();
    for (let i = 0; i < 4; i++) data = (await renderRotatedVariants(data, 90, "product")).variants.find((v) => v.suffix === "orig")!.data;
    const meta = await sharp(data).metadata();
    expect([meta.width, meta.height]).toEqual([600, 300]);
    expect(isRed(await pixel(data, 100, 150))).toBe(true);
  });
});

describe("envoi d'une photo avec la rotation choisie dans le formulaire de création", () => {
  const jpeg = async () => new File([new Uint8Array(await sharp(await landscape()).jpeg().toBuffer())], "a.jpg", { type: "image/jpeg" });
  it("rotation 90° : fichiers en portrait, dimensions inversées, gauche en haut", async () => {
    const result = await processImage(await jpeg(), "product", "00000000-0000-4000-8000-000000000000", 90);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect([result.image.width, result.image.height]).toEqual([300, 600]);
    const orig = readFileSync(path.join(UPLOADS, `${result.image.key}-orig.webp`));
    expect([(await sharp(orig).metadata()).width, (await sharp(orig).metadata()).height]).toEqual([300, 600]);
    expect(isRed(await pixel(orig, 150, 100))).toBe(true);
  });
  it("sans rotation : photo telle qu'envoyée", async () => {
    const result = await processImage(await jpeg(), "product", "00000000-0000-4000-8000-000000000000");
    expect(result.ok && [result.image.width, result.image.height]).toEqual([600, 300]);
  });
});

describe("photo de référence pour l'IA (lue en mémoire)", () => {
  it("redressée selon l'EXIF, réduite, sans métadonnées, rien écrit sur le disque", async () => {
    const before = (await import("node:fs")).readdirSync(UPLOADS, { recursive: true }).length;
    // Pixels stockés tournés + orientation EXIF 6 : redressée, l'image est en paysage, rouge à gauche.
    const stored = await sharp(await landscape()).rotate(-90).resize(1500, 3000).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const result = await readReferenceImage(new File([new Uint8Array(stored)], "dos.jpg", { type: "image/jpeg" }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const png = await sharp(result.png).metadata();
    expect([png.width, png.height]).toEqual([1536, 768]);
    expect(png.exif).toBeUndefined();
    expect(isRed(await pixel(result.png, 300, 384))).toBe(true);
    expect((await sharp(result.webp).metadata()).width).toBe(800);
    expect((await import("node:fs")).readdirSync(UPLOADS, { recursive: true }).length).toBe(before);
  });
  it("refuse ce qui n'est pas une photo exploitable", async () => {
    const svg = new File([new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'/>")], "x.svg", { type: "image/svg+xml" });
    expect(await readReferenceImage(svg)).toMatchObject({ ok: false });
    const tiny = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#fff" } }).jpeg().toBuffer();
    expect(await readReferenceImage(new File([new Uint8Array(tiny)], "t.jpg"))).toMatchObject({ ok: false, error: expect.stringMatching(/trop petite/) });
    expect(await readReferenceImage(new File([new Uint8Array([1, 2, 3])], "x.jpg"))).toMatchObject({ ok: false });
  });
});

describe("logo du magasin", () => {
  const file = (data: Buffer | string, name: string, type: string) =>
    new File([typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data)], name, { type });
  const files = (key: string) => (IMAGE_SIZES_LOGO as readonly number[]).map((w) => path.join(UPLOADS, `${key}-${w}.webp`));
  const IMAGE_SIZES_LOGO = [128, 256, 512] as const;

  it("accepte un petit logo allongé (180 × 60 PNG, transparence intérieure conservée)", async () => {
    const png = await sharp({ create: { width: 180, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="60"><rect x="10" y="10" width="60" height="40" fill="#c00"/><rect x="110" y="10" width="60" height="40" fill="#c00"/></svg>`) }])
      .png()
      .toBuffer();
    const result = await processImage(file(png, "logo.png", "image/png"), "logo");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const meta = await sharp(readFileSync(files(result.image.key)[0]!)).metadata();
    expect([meta.format, meta.hasAlpha]).toEqual(["webp", true]);
  });
  it("accepte un logo JPEG", async () => {
    const jpeg = await sharp({ create: { width: 400, height: 120, channels: 3, background: "#0a6" } }).jpeg().toBuffer();
    expect(await processImage(file(jpeg, "logo.jpg", "image/jpeg"), "logo")).toMatchObject({ ok: true });
  });
  it("SVG : converti en WebP net (512 px), aucun SVG enregistré", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" fill="#c00"/></svg>`;
    const result = await processImage(file(svg, "logo.svg", "image/svg+xml"), "logo");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const largest = await sharp(readFileSync(files(result.image.key)[2]!)).metadata();
    expect([largest.format, largest.width]).toEqual(["webp", 512]);
  });
  it("marges : blanches retirées ; logo sur aplat de couleur gardé entier (pas rogné au texte)", async () => {
    const badge = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="300" height="100" fill="#c00"/><rect x="100" y="40" width="100" height="20" fill="#fff"/></svg>`;
    const kept = await processImage(file(badge, "badge.svg", "image/svg+xml"), "logo");
    expect(kept.ok && (await sharp(readFileSync(files(kept.image.key)[2]!)).metadata()).width).toBe(512);
    expect(kept.ok && isRed(await pixel(readFileSync(files(kept.image.key)[2]!), 5, 5))).toBe(true);
    const margins = await sharp({ create: { width: 600, height: 300, channels: 3, background: "#fff" } })
      .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#c00"/></svg>`), left: 200, top: 100 }])
      .png()
      .toBuffer();
    const trimmed = await processImage(file(margins, "m.png", "image/png"), "logo");
    const meta = trimmed.ok ? await sharp(readFileSync(files(trimmed.image.key)[2]!)).metadata() : null;
    expect([meta?.width, meta?.height]).toEqual([200, 100]); // marges blanches retirées, pas d'agrandissement
  });
  it("SVG dangereux refusé ; SVG refusé hors logo", async () => {
    const evil = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><image href="file:///etc/passwd"/></svg>`;
    expect(await processImage(file(evil, "x.svg", "image/svg+xml"), "logo")).toMatchObject({ ok: false, error: expect.stringMatching(/non autorisés/) });
    const plain = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400"/></svg>`;
    expect(await processImage(file(plain, "x.svg", "image/svg+xml"), "product")).toMatchObject({ ok: false, error: expect.stringMatching(/Format non accepté/) });
  });
  it("trop petit (moins de 32 px) : message explicite ; photo produit : 200 px minimum maintenu", async () => {
    const tiny = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#fff" } }).png().toBuffer();
    expect(await processImage(file(tiny, "t.png", "image/png"), "logo")).toMatchObject({ ok: false, error: "Image trop petite (32 × 32 pixels minimum)." });
    const small = await sharp({ create: { width: 180, height: 60, channels: 3, background: "#fff" } }).png().toBuffer();
    expect(await processImage(file(small, "s.png", "image/png"), "product")).toMatchObject({ ok: false, error: expect.stringMatching(/200 × 200/) });
  });
  it.skipIf(process.getuid?.() === 0)("dossier d'images non accessible en écriture : message explicite, pas d'exception", async () => {
    const { chmodSync, mkdirSync } = await import("node:fs");
    const dir = path.join(UPLOADS, "settings", "logo");
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, 0o500);
    try {
      const png = await sharp({ create: { width: 300, height: 80, channels: 3, background: "#c00" } }).png().toBuffer();
      expect(await processImage(file(png, "logo.png", "image/png"), "logo")).toMatchObject({ ok: false, error: expect.stringMatching(/accessible en écriture/) });
    } finally {
      chmodSync(dir, 0o755);
    }
  });
  it("fichier illisible : erreur claire, pas d'exception", async () => {
    expect(await processImage(file(Buffer.from([1, 2, 3]), "x.png", "image/png"), "logo")).toMatchObject({ ok: false, error: expect.stringMatching(/lisible/) });
  });
});

describe("favicon (icône de l'onglet)", () => {
  const file = (data: Buffer | string, name: string, type: string) =>
    new File([typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data)], name, { type });
  const SIZES = [32, 180, 512] as const;
  const files = (key: string) => SIZES.map((s) => path.join(UPLOADS, `${key}-${s}.png`));

  it("logo allongé (300 × 100) : 3 PNG CARRÉS 32 / 180 / 512, fond transparent autour, centré", async () => {
    const wide = await sharp({ create: { width: 300, height: 100, channels: 3, background: "#c00" } }).png().toBuffer();
    const result = await processImage(file(wide, "f.png", "image/png"), "favicon");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.image.key).toMatch(/^settings\/favicon\/[0-9a-f]{32}$/);
    for (const [i, f] of files(result.image.key).entries()) {
      const meta = await sharp(readFileSync(f)).metadata();
      expect([meta.format, meta.width, meta.height, meta.hasAlpha]).toEqual(["png", SIZES[i], SIZES[i], true]);
    }
    const big = readFileSync(files(result.image.key)[2]!);
    const { data, info } = await sharp(big).raw().toBuffer({ resolveWithObject: true });
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * 4 + 3]!;
    expect(alphaAt(256, 10)).toBe(0); // bande transparente au-dessus
    expect(alphaAt(256, 256)).toBe(255); // image au centre
  });

  it("SVG accepté (contrôlé, converti en PNG) ; fichier .ico refusé avec un message clair", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30" fill="#06c"/></svg>`;
    const ok = await processImage(file(svg, "f.svg", "image/svg+xml"), "favicon");
    expect(ok.ok && (await sharp(readFileSync(files(ok.image.key)[2]!)).metadata()).format).toBe("png");
    // En-tête ICO (Windows) : non décodable → refusé, aucune exception.
    const ico = Buffer.from([0, 0, 1, 0, 1, 0, 32, 32, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0]);
    expect(await processImage(file(ico, "f.ico", "image/x-icon"), "favicon")).toMatchObject({ ok: false });
    const evil = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><script>alert(1)</script></svg>`;
    expect(await processImage(file(evil, "x.svg", "image/svg+xml"), "favicon")).toMatchObject({ ok: false });
  });

  it("trop petit (moins de 32 px) refusé ; suppression : les 3 PNG sont retirés du disque", async () => {
    const tiny = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#000" } }).png().toBuffer();
    expect(await processImage(file(tiny, "t.png", "image/png"), "favicon")).toMatchObject({ ok: false, error: "Image trop petite (32 × 32 pixels minimum)." });
    const sq = await sharp({ create: { width: 256, height: 256, channels: 3, background: "#0a6" } }).png().toBuffer();
    const result = await processImage(file(sq, "f.png", "image/png"), "favicon");
    if (!result.ok) throw new Error(result.error);
    const { existsSync } = await import("node:fs");
    expect(files(result.image.key).every((f) => existsSync(f))).toBe(true);
    await deleteImageFiles(result.image.key, "favicon");
    expect(files(result.image.key).some((f) => existsSync(f))).toBe(false);
  });
});
