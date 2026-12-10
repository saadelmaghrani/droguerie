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

describe("génération d'une photo IA", () => {
  it("nom et notes transmis dans la consigne (identifier le contenu d'un emballage)", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true, [], { name: "Agrafes 26/6 x1000", notes: "" });
    expect(s.prompts[0]).toContain(`- name: "Agrafes 26/6 x1000"`);
    expect(s.prompts[0]).toContain("CONTENTS — only when the product is SMALL ITEMS");
  });

  it("lot de petits articles (« Agrafes … ») : échantillon IMPOSÉ, et image gardée entière (pas de re-détourage)", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true, [], { name: "Agrafes Uni Guard 131/6 mm (5 000 pièces)" });
    expect(s.prompts[0]).toMatch(/PACK OF SMALL ITEMS — MANDATORY[\s\S]*\(agrafe\)[\s\S]*do NOT show the pack alone/);
    expect(s.cutoutOptions).toEqual([]); // fond seulement blanchi : les fines agrafes ne sont pas effacées
  });

  it("produit ordinaire : pas d'obligation, image 2 jamais concernée", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true, [], { name: "Visseuse sans fil 18 V" });
    await sceneFromOpenAi(await photo(), 1, "white", true, [], { name: "Agrafes 131/6" });
    expect(s.prompts.every((p) => !p.includes("PACK OF SMALL ITEMS"))).toBe(true);
  });

  it("fond blanc, image 1 : détourage SANS isolement d'exemplaire unique (contenu gardé) ; image 2 : réglage normal", async () => {
    await sceneFromOpenAi(await photo(), 0, "white", true);
    await sceneFromOpenAi(await photo(), 1, "white", true);
    expect(s.cutoutOptions).toEqual([{ singleItem: false }, { singleItem: true }]);
  });
});
