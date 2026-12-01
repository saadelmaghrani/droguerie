import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { renderRotatedVariants } from "./images";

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
