import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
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
import { convertHeicToJpeg, HEIC_UNSUPPORTED_MESSAGE, heicDecodingAvailable, processImage, readReferenceImage, renderRotatedVariants } from "./images";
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

describe("photos HEIC / HEIF", () => {
  const count = () => readdirSync(UPLOADS, { recursive: true }).length;
  it("le serveur annonce s'il sait décoder le HEIC d'iPhone (d'après la libvips de sharp)", () => {
    const suffixes = (sharp.format.heif.input as { fileSuffix?: string[] }).fileSuffix ?? [];
    expect(heicDecodingAvailable()).toBe(suffixes.includes(".heic"));
  });
  it("HEIF en AV1 (décodable partout) : accepté, redressé, sans métadonnées", async () => {
    const heif = await sharp(await landscape()).withExif({ IFD0: { Copyright: "secret" } }).heif({ compression: "av1" }).toBuffer();
    const file = () => new File([new Uint8Array(heif)], "photo.heif", { type: "image/heif" });
    const processed = await processImage(file(), "product", "00000000-0000-4000-8000-000000000000");
    expect(processed.ok && [processed.image.width, processed.image.height]).toEqual([600, 300]);
    const converted = await convertHeicToJpeg(file());
    expect(converted.ok).toBe(true);
    if (!converted.ok) return;
    const meta = await sharp(converted.jpeg).metadata();
    expect([meta.format, meta.width, meta.height, meta.exif]).toEqual(["jpeg", 600, 300, undefined]);
    expect(isRed(await pixel(converted.jpeg, 100, 150))).toBe(true);
  });
  it("conversion réservée au HEIC (un JPEG n'est pas « converti »)", async () => {
    const jpeg = await sharp(await landscape()).jpeg().toBuffer();
    expect(await convertHeicToJpeg(new File([new Uint8Array(jpeg)], "a.jpg"))).toEqual({ ok: false, error: "Ce fichier n'est pas une photo HEIC." });
  });

  // Vraie photo HEIC (compression HEVC, comme un iPhone) : fichier du système macOS, absent ailleurs → test sauté.
  const SAMPLE = "/System/Library/Desktop Pictures/.thumbnails/Valley Light.heic";
  describe.skipIf(!existsSync(SAMPLE))("HEIC en HEVC (iPhone)", () => {
    const heic = () => new File([new Uint8Array(readFileSync(SAMPLE))], "IMG_0001.HEIC", { type: "" });
    it("sans codec HEVC : message explicite partout, aucun fichier écrit ; avec codec : converti", async () => {
      const before = count();
      const [processed, reference, converted] = await Promise.all([
        processImage(heic(), "product", "00000000-0000-4000-8000-000000000000"),
        readReferenceImage(heic()),
        convertHeicToJpeg(heic()),
      ]);
      if (heicDecodingAvailable()) {
        expect([processed.ok, reference.ok, converted.ok]).toEqual([true, true, true]);
      } else {
        for (const r of [processed, reference, converted]) expect(r).toEqual({ ok: false, error: HEIC_UNSUPPORTED_MESSAGE });
        expect(HEIC_UNSUPPORTED_MESSAGE).toMatch(/HEIC \(iPhone\).*Safari.*JPEG/);
        expect(count()).toBe(before);
      }
    });
  });
});
