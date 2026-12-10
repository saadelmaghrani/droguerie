// Favicon par défaut : un vrai fichier .ico (16 / 32 / 48 px) montrant seulement la lettre « A », centrée.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { DEFAULT_FAVICON_ICO as ico, DEFAULT_FAVICON_VERSION } from "./default-favicon";

/** Entrées du répertoire ICO : taille + image (PNG). */
const entries = () =>
  Array.from({ length: ico.readUInt16LE(4) }, (_, i) => {
    const at = 6 + i * 16;
    const size = ico.readUInt8(at) || 256;
    return { size, png: ico.subarray(ico.readUInt32LE(at + 12), ico.readUInt32LE(at + 12) + ico.readUInt32LE(at + 8)) };
  });

describe("favicon par défaut", () => {
  it("version = empreinte du CONTENU (change automatiquement si l'icône change)", () => {
    expect(DEFAULT_FAVICON_VERSION).toBe(createHash("sha256").update(ico).digest("hex").slice(0, 10));
  });

  it("fichier .ico valide : 16, 32 et 48 px, images PNG carrées", async () => {
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]); // en-tête ICO
    expect(entries().map((e) => e.size)).toEqual([16, 32, 48]);
    for (const { size, png } of entries()) {
      const meta = await sharp(png).metadata();
      expect([meta.format, meta.width, meta.height, meta.hasAlpha]).toEqual(["png", size, size, true]);
    }
  });

  it("lettre « A » seule, centrée : sommet et jambages pleins, coins et creux transparents", async () => {
    const { data } = await sharp(entries()[2]!.png).raw().toBuffer({ resolveWithObject: true }); // 48 px
    const alpha = (x: number, y: number) => data[(y * 48 + x) * 4 + 3]!;
    expect(alpha(24, 6)).toBeGreaterThan(200); // sommet du A, au centre
    expect(alpha(9, 43)).toBeGreaterThan(200); // jambage gauche
    expect(alpha(38, 43)).toBeGreaterThan(200); // jambage droit (symétrique)
    expect(alpha(24, 34)).toBeGreaterThan(200); // barre horizontale
    expect(alpha(24, 26)).toBe(0); // creux du A
    for (const [x, y] of [[1, 1], [46, 1], [24, 46]]) expect(alpha(x, y)).toBe(0); // coins + sous la barre : fond transparent
  });
});
