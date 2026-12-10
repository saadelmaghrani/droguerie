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

  it("le redessin n'ajoute jamais de contenu (une boîte reste seule ; le contenu passe par la photo hybride)", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true, [], { name: "Agrafes 131/6" });
    expect(s.prompts[0]).not.toMatch(/CONTENTS|sample of its real contents/);
    expect(s.prompts[0]).toMatch(/with nothing around it — never invent the product that is inside/);
  });

  it("fond blanc : détourage final avec isolement d'un exemplaire unique (comme avant)", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true);
    await sceneFromOpenAi(await photo(), 1, "white", false);
    expect(s.cutoutOptions).toEqual([{ singleItem: true }, { singleItem: false }]);
  });
});
