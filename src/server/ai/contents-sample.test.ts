// Photo hybride « emballage + contenu » : consigne (échantillon SEUL), détourage de l'échantillon, disposition, et
// surtout : les pixels de l'EMBALLAGE sont ceux de la photo (jamais redessinés). Client OpenAI simulé.
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ requests: [] as Record<string, unknown>[], reply: null as Buffer | null, cutouts: 0 }));
vi.mock("./client", () => ({
  openai: async () => ({
    images: {
      generate: async (request: Record<string, unknown>) => {
        s.requests.push(request);
        return { data: [{ b64_json: s.reply!.toString("base64") }], usage: { input_tokens: 10, output_tokens: 20 } };
      },
    },
  }),
}));
vi.mock("./studio-cutout", async (importOriginal) => {
  const real = await importOriginal<typeof import("./studio-cutout")>();
  return { ...real, cutoutProduct: async (png: Buffer) => (s.cutouts++, { png, width: 10, height: 10 }) };
});

import { composePackWithContents, contentsPrompt, generateContentsSample, packContentsLayout, toSampleCutout } from "./contents-sample";

const sample = { itemEn: "one strip of galvanized staples, 13 mm crown, 6 mm legs", count: 2, widthRatio: 0.45 };
/** Emballage détouré de test : orange avec une bande bleue (texte imprimé simulé), fond transparent autour. */
const pack = async () => {
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="600"><rect width="300" height="600" fill="#f97316"/><rect x="40" y="100" width="220" height="60" fill="#1d4ed8"/></svg>`)).png().toBuffer();
  return { png, width: 300, height: 600 };
};
/** Échantillon transparent : barrette grise au centre d'un carré transparent. */
const transparentStrip = () =>
  sharp({ create: { width: 400, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect x="100" y="180" width="200" height="40" fill="#9ca3af"/></svg>`) }])
    .png()
    .toBuffer();

beforeEach(() => Object.assign(s, { requests: [], reply: null, cutouts: 0 }));

describe("consigne de l'échantillon", () => {
  it("l'échantillon SEUL, isolé, sans boîte, texte ni logo ; nombre de pièces ; fond transparent ; photo réaliste", () => {
    const prompt = contentsPrompt(sample);
    expect(prompt).toContain("ONLY 2 of the following");
    expect(prompt).toContain(sample.itemEn);
    expect(prompt).toMatch(/no box, no packaging, no label[\s\S]*no text, no numbers, no logo, no brand/);
    expect(prompt).toMatch(/BACKGROUND: fully transparent/);
    expect(prompt).toMatch(/Not an illustration, drawing or 3D render/);
    expect(contentsPrompt({ ...sample, count: 1 })).toContain("ONLY exactly one of the following");
  });
});

describe("génération (OpenAI simulé)", () => {
  it("images.generate : modèle d'image, fond transparent, PNG carré, qualité medium ; échantillon recadré au plus près", async () => {
    s.reply = await transparentStrip();
    const result = await generateContentsSample(sample);
    expect(s.requests[0]).toMatchObject({ background: "transparent", output_format: "png", size: "1024x1024", quality: "medium" });
    expect([result.cut.width, result.cut.height]).toEqual([200, 40]); // transparence du modèle gardée, rognée
    expect(s.cutouts).toBe(0);
    expect([result.inputTokens, result.outputTokens]).toEqual([10, 20]);
  });
  it("fond opaque malgré la demande : détourage local de toutes les pièces", async () => {
    s.reply = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#fff" } }).png().toBuffer();
    await toSampleCutout(s.reply);
    expect(s.cutouts).toBe(1);
  });
});

describe("disposition", () => {
  it("échantillon devant (base plus basse), à gauche, sur le BAS de l'emballage ; échelle réelle agrandie ; centré dans un carré ≥ 600", () => {
    const l = packContentsLayout({ width: 300, height: 600 }, { width: 200, height: 40 }, 0.45);
    expect(l.sample.width).toBe(189); // 0,45 × 1,4 × 300 (agrandi pour être lisible en vignette)
    expect(l.sample.top + l.sample.height).toBeGreaterThan(l.pack.top + l.pack.height); // plan avant
    expect(l.sample.left).toBeLessThan(l.pack.left);
    expect(l.sample.left + l.sample.width - l.pack.left).toBeLessThanOrEqual(Math.round(300 * 0.35)); // chevauchement borné
    expect(l.sample.top).toBeGreaterThan(l.pack.top + 600 * 0.5); // le haut de l'emballage (marque, référence) reste dégagé
    expect(packContentsLayout({ width: 300, height: 600 }, { width: 200, height: 40 }, 0.1).sample.width).toBe(150); // minimum 50 %
    expect(l.side).toBeGreaterThanOrEqual(600);
    const groupLeft = l.sample.left;
    const groupRight = l.pack.left + l.pack.width;
    expect(Math.abs(groupLeft - (l.side - groupRight))).toBeLessThanOrEqual(1);
  });
  it("échantillon très haut : plafonné à 45 % de la hauteur de l'emballage ; ratio absurde borné", () => {
    const l = packContentsLayout({ width: 300, height: 600 }, { width: 50, height: 500 }, 0.8);
    expect(l.sample.height).toBeLessThanOrEqual(270);
    expect(packContentsLayout({ width: 300, height: 600 }, { width: 200, height: 40 }, 5).sample.width).toBe(270); // plafond 90 %
  });
});

describe("composition", () => {
  it("emballage : pixels IDENTIQUES à la photo détourée (orange et bande « texte » bleue) ; échantillon visible devant ; fond blanc", async () => {
    const p = await pack();
    const cut = await toSampleCutout(await transparentStrip());
    const out = await sharp(await composePackWithContents(p, cut, 0.45)).raw().toBuffer({ resolveWithObject: true });
    const l = packContentsLayout(p, cut, 0.45);
    const px = (x: number, y: number) => [...out.data.subarray((y * out.info.width + x) * 3, (y * out.info.width + x) * 3 + 3)];
    expect(px(l.pack.left + 150, l.pack.top + 130)).toEqual([29, 78, 216]); // bande bleue intacte
    expect(px(l.pack.left + 250, l.pack.top + 400)).toEqual([249, 115, 22]); // orange intact
    expect(px(l.sample.left + Math.round(l.sample.width / 2), l.sample.top + Math.round(l.sample.height / 2))).toEqual([156, 163, 175]); // échantillon
    expect(px(2, 2)).toEqual([255, 255, 255]); // fond blanc pur
    expect(out.info.width).toBe(out.info.height);
  });
});
