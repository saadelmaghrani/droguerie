// Brouillon IA : le TEXTE (étape la plus longue sans photos IA) démarre sans attendre l'enregistrement de la photo ;
// photo refusée → texte lancé rattaché à rien (refusé) ; copie en mémoire illisible → repli sur la taille 800 enregistrée.
// Base, fichiers, détourage et OpenAI simulés.
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  events: [] as string[],
  releaseUpload: null as null | (() => void),
  uploadOk: true,
  textPhotoOk: true,
  rejected: 0,
  generations: [] as Record<string, unknown>[],
  cutouts: 0,
  sceneArgs: [] as unknown[][],
  contents: null as null | { itemEn: string; count: number; widthRatio: number },
  hybrid: [] as unknown[],
  banners: [] as unknown[][],
  bannerFails: false,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    productDraft: { findMany: async () => [], create: async () => void s.events.push("brouillon créé") },
    aiGeneration: {
      create: async ({ data }: { data: Record<string, unknown> }) => void s.generations.push(data),
      updateMany: async ({ data }: { data: { status: string } }) => void (data.status === "REJECTED" && s.rejected++),
    },
    category: { findMany: async () => [{ id: "c1", name: "Entretien", slug: "entretien" }] },
    product: { findMany: async () => [] },
  },
}));
vi.mock("@/server/media/images", () => ({
  processImage: async (_file: File) => {
    if (_file.name === "photo.jpg") {
      s.events.push("enregistrement photo : début");
      await new Promise<void>((resolve) => (s.releaseUpload = resolve));
      s.events.push("enregistrement photo : fin");
      return s.uploadOk ? { ok: true, image: { key: "products/d/photo", width: 2400, height: 1800 } } : { ok: false, error: "Ce fichier n'est pas une image lisible." };
    }
    return { ok: true, image: { key: `products/d/${_file.name}`, width: 800, height: 800 } };
  },
  readReferenceImage: async () => (s.textPhotoOk ? { ok: true, png: Buffer.from("png"), webp: Buffer.from("memoire-800") } : { ok: false, error: "illisible" }),
  deleteImageFiles: async () => {},
}));
vi.mock("@/server/media/storage", () => ({ localStorage: { read: async (file: string) => Buffer.from(file) } }));
vi.mock("./studio-cutout", () => ({ cutoutProduct: async () => (s.cutouts++, {}), composeWhite: async () => Buffer.from("blanc") }));
vi.mock("./budget", () => ({ budgetError: async () => null, plannedCostUsd: () => 0 }));
vi.mock("./client", () => ({ currentKeyHint: async () => null, aiWebSearchEnabled: () => true }));
vi.mock("@/server/products/images-service", () => ({ rotateImage: vi.fn() }));
vi.mock("./scenes-openai", () => ({
  sceneFromOpenAi: async (...args: unknown[]) => (s.sceneArgs.push(args), { png: Buffer.from("scene"), model: "image", inputTokens: 1, outputTokens: 1 }),
  estimateImageCostUsd: () => 0,
}));
vi.mock("./product-text", () => ({
  generateProductText: async (photos: Buffer[]) => {
    s.events.push(`texte : appel OpenAI (${photos[0]!.toString()})`);
    // Débloque l'enregistrement : prouve que le texte a démarré AVANT sa fin.
    s.releaseUpload?.();
    return { suggestion: { name: "Éponge", description: "Double face.", category: null, contents: s.contents }, model: "m", inputTokens: 1, outputTokens: 1 };
  },
}));

vi.mock("@/server/media/product-banner", () => ({
  createProductBanner: async (folder: string, photos: Buffer[]) => {
    s.banners.push([folder, photos.map((p) => p.toString())]);
    if (s.bannerFails) throw new Error("disque plein");
    return { key: `products/${folder}/banner.gif`, url: `/media/products/${folder}/banner.gif`, format: "gif", bytes: 500_000, width: 960, height: 480 };
  },
  removeProductBanners: async () => {},
}));
vi.mock("./category-corrections", () => ({ recentCorrections: async () => [] }));
vi.mock("./contents-sample", () => ({
  generateContentsSample: async (sample: unknown) => (s.hybrid.push(["échantillon", sample]), { cut: { png: Buffer.from("x"), width: 1, height: 1 }, model: "image", inputTokens: 1, outputTokens: 1 }),
  composePackWithContents: async (_pack: unknown, _cut: unknown, ratio: number) => (s.hybrid.push(["composition", ratio]), Buffer.from("hybride")),
}));

import { createProductDraft } from "./draft-service";

const file = () => new File([new Uint8Array([1])], "photo.jpg", { type: "image/jpeg" });
const hints = { name: "", description: "", brand: "", reference: "", categoryName: "", notes: "" };
const create = (extraCount: 0 | 1 = 0) => createProductDraft(file(), [], hints, "admin", { extraCount });

beforeEach(() => {
  Object.assign(s, { events: [], releaseUpload: null, uploadOk: true, textPhotoOk: true, rejected: 0, generations: [], cutouts: 0, sceneArgs: [], contents: null, hybrid: [], banners: [], bannerFails: false });
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("vitesse du brouillon IA", () => {
  it("le texte part chez OpenAI PENDANT l'enregistrement de la photo (copie 800 px en mémoire)", async () => {
    const result = await create();
    expect(result).toMatchObject({ ok: true, text: { ok: true } });
    expect(s.events.indexOf("texte : appel OpenAI (memoire-800)")).toBeLessThan(s.events.indexOf("enregistrement photo : fin"));
    // Historique : le texte reste rattaché à la photo enregistrée.
    expect(s.generations.find((g) => g.type === "TEXT")).toMatchObject({ inputImageKey: "products/d/photo", status: "PENDING" });
  });

  it("journal du serveur : durée totale et étapes (où passe le temps)", async () => {
    await create();
    expect(console.info).toHaveBeenCalledWith(expect.stringMatching(/^\[IA\] Brouillon .+ prêt en \d+\.\d s — .*(photo enregistrée|texte).*(photo enregistrée|texte)/));
  });

  it("photo refusée : erreur affichée, texte déjà lancé marqué « refusé » (rattaché à rien)", async () => {
    s.uploadOk = false;
    expect(await create()).toEqual({ ok: false, message: "Ce fichier n'est pas une image lisible." });
    expect(s.rejected).toBe(1);
    expect(s.events).not.toContain("brouillon créé");
  });

  it("copie en mémoire illisible (rare) : texte fait APRÈS l'enregistrement, sur la taille 800 enregistrée", async () => {
    s.textPhotoOk = false;
    const pending = create();
    await vi.waitFor(() => expect(s.releaseUpload).not.toBeNull());
    s.releaseUpload!();
    expect(await pending).toMatchObject({ ok: true, text: { ok: true } });
    expect(s.events).toContain("texte : appel OpenAI (products/d/photo-800.webp)");
    expect(s.events.indexOf("enregistrement photo : fin")).toBeLessThan(s.events.findIndex((e) => e.startsWith("texte")));
  });
});

describe("option « Aucune » photo IA", () => {
  it("photo d'origine gardée telle quelle : AUCUN détourage, pas de fond blanc (studio = null)", async () => {
    const pending = create(0);
    const result = await pending;
    expect(result).toMatchObject({ ok: true, studio: null, extras: [], original: { key: "products/d/photo" } });
    expect(s.cutouts).toBe(0);
    expect(s.generations.some((g) => g.type === "IMAGE_STUDIO")).toBe(false);
  });

  it("1 photo IA demandée : fond blanc (détourage) ET photo IA préparés, comme avant", async () => {
    const result = await create(1);
    expect(result).toMatchObject({ ok: true, studio: { ok: true }, extras: [{ slot: "ai-0", part: { ok: true } }] });
    expect(s.cutouts).toBe(1);
    // Nom PROPOSÉ par l'IA texte (champ encore vide) transmis au générateur d'image : il sait ce qu'est le produit.
    expect(s.sceneArgs[0]!.at(-1)).toEqual({ name: "Éponge", notes: "", reference: "", parts: null });
  });
});

describe("photo hybride emballage + contenu (détectée par l'IA texte)", () => {
  const staples = { itemEn: "one strip of galvanized staples", count: 2, widthRatio: 0.45 };
  it("lot de pièces, 1 photo IA : emballage RESTAURÉ par l'IA + pièces décrites par l'IA texte (pas de photo hybride)", async () => {
    s.contents = staples;
    const result = await create(1);
    expect(result).toMatchObject({ ok: true, extras: [{ slot: "ai-0", label: "Studio IA : emballage restauré + pièces", part: { ok: true } }] });
    expect(s.sceneArgs[0]!.at(-1)).toMatchObject({ parts: { itemEn: staples.itemEn, count: 2 } });
    expect(s.hybrid).toEqual([]);
  });
  it("lot de pièces, 2 photos IA : 1re = restaurée + pièces ; 2e = photo HYBRIDE fidèle (emballage d'origine + échantillon)", async () => {
    s.contents = staples;
    const result = await createProductDraft(file(), [], hints, "admin", { extraCount: 2 });
    expect(result).toMatchObject({
      ok: true,
      extras: [
        { slot: "ai-0", label: "Studio IA : emballage restauré + pièces" },
        { slot: "ai-1", label: "Emballage d'origine + contenu (IA)", part: { ok: true, value: { composite: "contents" } } },
      ],
    });
    expect(s.sceneArgs).toHaveLength(1); // seule la 1re est redessinée
    expect(s.hybrid).toEqual([["échantillon", staples], ["composition", 0.45]]);
    expect(s.cutouts).toBe(1); // détourage partagé : fond blanc + emballage de la photo hybride
  });
  it("produit ordinaire (pas de contenu détecté) : photo IA classique, comme avant", async () => {
    const result = await create(1);
    expect(result).toMatchObject({ ok: true, extras: [{ slot: "ai-0", part: { ok: true } }] });
    expect(s.sceneArgs).toHaveLength(1);
    expect(s.hybrid).toEqual([]);
  });
  it("« Aucune » : ni photo hybride ni détourage, même pour un lot détecté", async () => {
    s.contents = staples;
    expect(await create(0)).toMatchObject({ ok: true, studio: null, extras: [] });
    expect(s.hybrid).toEqual([]);
    expect(s.cutouts).toBe(0);
  });
});

describe("bannière animée (GIF) des produits créés avec l'IA", () => {
  it("photo IA réussie : bannière créée à partir de la photo fond blanc et de la photo IA, dans le dossier du brouillon", async () => {
    const result = await create(1);
    expect(result).toMatchObject({ ok: true, banner: { format: "gif", url: expect.stringMatching(/^\/media\/products\/.+\/banner\.gif$/) } });
    expect(s.banners).toHaveLength(1);
    expect(s.banners[0]![1]).toEqual(["products/d/studio.png-800.webp", "products/d/ai-0.png-800.webp"]);
  });
  it("« Aucune » photo IA : pas de bannière", async () => {
    expect(await create(0)).toMatchObject({ ok: true, banner: null });
    expect(s.banners).toEqual([]);
  });
  it("échec de la bannière : proposition intacte (bannière absente, erreur journalisée)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    s.bannerFails = true;
    expect(await create(1)).toMatchObject({ ok: true, studio: { ok: true }, extras: [{ part: { ok: true } }], banner: null });
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/bannière non créée/), expect.anything());
  });
});

