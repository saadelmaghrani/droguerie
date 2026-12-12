// sceneFromOpenAi : consigne envoyée (informations produit) et détourage final — image 1 sans isolement d'un exemplaire
// unique (l'échantillon de contenu devant l'emballage est gardé). Client OpenAI et détourage simulés : aucun appel réel.
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ prompts: [] as string[], cutoutOptions: [] as unknown[] }));
vi.mock("./client", () => ({
  openai: async () => ({
    images: {
      edit: async ({ prompt }: { prompt: string }) => {
        s.prompts.push(prompt);
        const png = await (await import("sharp")).default({ create: { width: 64, height: 64, channels: 3, background: "#fff" } }).png().toBuffer();
        return { data: [{ b64_json: png.toString("base64") }], usage: { input_tokens: 1, output_tokens: 1 } };
      },
    },
  }),
}));
vi.mock("./studio-cutout", () => ({
  cutoutProduct: async (_png: Buffer, options: unknown) => (s.cutoutOptions.push(options), {}),
  composeWhite: async () => Buffer.from("blanc"),
}));

import { sceneFromOpenAi } from "./scenes-openai";

const photo = () => sharp({ create: { width: 200, height: 200, channels: 3, background: "#c00" } }).png().toBuffer();
beforeEach(() => Object.assign(s, { prompts: [], cutoutOptions: [] }));

describe("génération d'une photo IA (redessin)", () => {
  it("nom et notes transmis dans la consigne", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true, [], { name: "Visseuse sans fil 18 V", notes: "" });
    expect(s.prompts[0]).toContain(`- name: "Visseuse sans fil 18 V"`);
  });

  it("emballage restauré « comme neuf » (textes recopiés à l'identique) sur les 2 images", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true);
    await sceneFromOpenAi(await photo(), 1, "white", true);
    for (const p of s.prompts) expect(p).toContain("PACKAGING RESTORATION (studio quality)");
  });

  it("pièces détectées (image 1) : bloc SMALL PARTS + référence ; image gardée entière (fond seulement blanchi)", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true, [], { name: "Injecteurs gaz", reference: "INJ-075", parts: { itemEn: "brass gas injector nozzle, 0.75 mm", count: 3 } });
    expect(s.prompts[0]).toMatch(/SMALL PARTS: this product contains or consists of small parts — brass gas injector nozzle, 0\.75 mm/);
    expect(s.prompts[0]).toMatch(/place 3 loose pieces/);
    expect(s.prompts[0]).toContain(`- reference: "INJ-075"`);
    expect(s.cutoutOptions).toEqual([]); // pas de re-détourage : les petites pièces détachées sont gardées
  });

  it("sans pièces détectées, ou image 2 : pas de bloc SMALL PARTS", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true, [], { name: "Visseuse 18 V" });
    await sceneFromOpenAi(await photo(), 1, "white", true, [], { parts: { itemEn: "screw", count: 2 } });
    expect(s.prompts.every((p) => !p.includes("SMALL PARTS: this product"))).toBe(true);
  });

  it("fond blanc : détourage final avec isolement d'un exemplaire unique (comme avant)", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true);
    await sceneFromOpenAi(await photo(), 1, "white", false);
    expect(s.cutoutOptions).toEqual([{ singleItem: true }, { singleItem: false }]);
  });
});
