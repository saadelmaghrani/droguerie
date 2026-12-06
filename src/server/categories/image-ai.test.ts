// Image de catégorie générée par l'IA : appel OpenAI (simulé), conversion WebP, traçage dans ai_generations,
// validation au clic sur « Enregistrer » (identifiant revérifié), abandon, purge, génération automatique.
// Base simulée en mémoire ; stockage dans un dossier temporaire (jamais storage/).
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const UPLOADS = await vi.hoisted(async () => {
  const [fs, os, nodePath] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "category-ai-test-"));
  process.env.UPLOAD_DIR = dir;
  return dir;
});

type Generation = { id: string; type: string; status: string; categoryId: string | null; output: unknown; createdAt: Date; estimatedCostUsd?: number; errorMessage?: string };
const db = vi.hoisted(() => ({
  generations: [] as Generation[],
  categories: [] as { id: string; name: string; description: string | null; imageKey: string | null }[],
  products: [] as { name: string; categoryId: string; images: { storageKey: string }[] }[],
  nextId: 1,
}));

vi.mock("@/lib/prisma", () => {
  const matches = (row: Record<string, unknown>, where: Record<string, unknown>) =>
    Object.entries(where).every(([field, condition]) => {
      const value = row[field];
      if (condition && typeof condition === "object" && !(condition instanceof Date)) {
        const c = condition as { gte?: Date; lt?: Date };
        if (c.gte) return (value as Date) >= c.gte;
        if (c.lt) return (value as Date) < c.lt;
      }
      return value === condition;
    });
  return {
    prisma: {
      aiGeneration: {
        create: async ({ data }: { data: Omit<Generation, "id" | "createdAt"> }) => {
          const row = { ...data, id: `00000000-0000-7000-8000-${String(db.nextId++).padStart(12, "0")}`, createdAt: new Date() } as Generation;
          db.generations.push(row);
          return row;
        },
        findFirst: async ({ where }: { where: Record<string, unknown> }) => db.generations.find((g) => matches(g, where)) ?? null,
        findMany: async ({ where }: { where: Record<string, unknown> }) => db.generations.filter((g) => matches(g, where)),
        updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Generation> }) => {
          const rows = db.generations.filter((g) => matches(g, where));
          rows.forEach((g) => Object.assign(g, data));
          return { count: rows.length };
        },
      },
      category: {
        findUnique: async ({ where }: { where: { id: string } }) => db.categories.find((c) => c.id === where.id) ?? null,
        findFirst: async ({ where }: { where: Record<string, unknown> }) => db.categories.find((c) => matches(c, where)) ?? null,
        updateMany: async ({ where, data }: { where: Record<string, unknown>; data: { imageKey: string } }) => {
          const rows = db.categories.filter((c) => matches(c, where));
          rows.forEach((c) => Object.assign(c, data));
          return { count: rows.length };
        },
      },
      product: {
        findMany: async ({ where, take }: { where: { categoryId: string }; take: number }) =>
          db.products.filter((p) => p.categoryId === where.categoryId).slice(0, take),
      },
    },
  };
});

const ai = vi.hoisted(() => ({
  enabled: true,
  overBudget: false,
  fail: null as Error | null,
  calls: [] as { method: "edit" | "generate"; prompt: string; images: number; size: string }[],
}));
vi.mock("@/server/ai/client", () => ({
  isAiFeatureEnabled: async () => ai.enabled,
  currentKeyHint: async () => "sk-…test",
  openai: async () => {
    const png = (await sharp({ create: { width: 1536, height: 1024, channels: 3, background: "#e5e7eb" } }).png().toBuffer()).toString("base64");
    const respond = async (method: "edit" | "generate", params: { prompt: string; image?: unknown[]; size: string }) => {
      ai.calls.push({ method, prompt: params.prompt, images: params.image?.length ?? 0, size: params.size });
      if (ai.fail) throw ai.fail;
      return { data: [{ b64_json: png }], usage: { input_tokens: 500, output_tokens: 1500 } };
    };
    return { images: { edit: (p: never) => respond("edit", p), generate: (p: never) => respond("generate", p) } };
  },
}));
vi.mock("@/server/ai/budget", async () => {
  const { AiError } = await import("@/server/ai/errors");
  return { budgetError: async () => (ai.overBudget ? new AiError("budget", "test") : null) };
});

import { AiError } from "@/server/ai/errors";
import {
  acceptCategoryImage,
  AiPausedError,
  autoGenerateCategoryImage,
  discardCategoryImage,
  generateCategoryImage,
  pendingCategoryImageKey,
  purgeStaleCategoryImages,
} from "./image-ai";

afterAll(() => rmSync(UPLOADS, { recursive: true, force: true }));
const files = (key: string) => ["320", "800"].map((w) => path.join(UPLOADS, `${key}-${w}.webp`));
const onDisk = (key: string) => files(key).every((f) => existsSync(f));
const categoryFiles = () => (existsSync(path.join(UPLOADS, "categories")) ? readdirSync(path.join(UPLOADS, "categories")).length : 0);

async function productPhoto(name: string): Promise<string> {
  const key = `products/p/${name}`;
  const webp = await sharp({ create: { width: 800, height: 800, channels: 3, background: "#cc3333" } }).webp().toBuffer();
  const { mkdirSync, writeFileSync } = await import("node:fs");
  mkdirSync(path.join(UPLOADS, "products/p"), { recursive: true });
  writeFileSync(path.join(UPLOADS, `${key}-800.webp`), webp);
  return key;
}

beforeEach(() => {
  db.generations = [];
  db.categories = [{ id: "cat-1", name: "Outillage", description: "Outils à main", imageKey: null }];
  db.products = [];
  ai.enabled = true;
  ai.overBudget = false;
  ai.fail = null;
  ai.calls = [];
});

describe("génération d'une image de catégorie", () => {
  it("catégorie avec produits : leurs photos (3 au plus) et leurs noms servent de références (images.edit)", async () => {
    for (const name of ["pince", "tournevis", "cutter", "foret"]) {
      db.products.push({ name: `Produit ${name}`, categoryId: "cat-1", images: [{ storageKey: await productPhoto(name) }] });
    }
    const image = await generateCategoryImage({ categoryId: "cat-1", name: "Outillage", status: "PENDING" });
    expect(ai.calls).toEqual([expect.objectContaining({ method: "edit", images: 3, size: "1536x1024" })]);
    expect(ai.calls[0]!.prompt).toContain('"Produit pince"');
    expect(ai.calls[0]!.prompt).toMatch(/REFERENCE PHOTOS/);
    expect(image.key).toMatch(/^categories\//);
    expect(image.previewUrl).toBe(`/media/${image.key}-800.webp`);
    expect(onDisk(image.key)).toBe(true);
    const meta = await sharp(files(image.key)[1]!).metadata();
    expect([meta.format, meta.width]).toEqual(["webp", 800]);
    expect(db.generations).toEqual([
      expect.objectContaining({ id: image.generationId, type: "IMAGE_CATEGORY", status: "PENDING", categoryId: "cat-1", output: { imageKey: image.key } }),
    ]);
    expect(db.generations[0]!.estimatedCostUsd).toBeGreaterThan(0);
  });

  it("nouvelle catégorie (aucun produit) : texte seul (images.generate)", async () => {
    await generateCategoryImage({ categoryId: null, name: "Jardin", description: "Arrosage", status: "PENDING" });
    expect(ai.calls).toEqual([expect.objectContaining({ method: "generate", images: 0 })]);
    expect(ai.calls[0]!.prompt).not.toMatch(/REFERENCE PHOTOS/);
  });

  it("IA en pause : aucun appel, aucune dépense", async () => {
    ai.enabled = false;
    await expect(generateCategoryImage({ categoryId: "cat-1", name: "Outillage", status: "PENDING" })).rejects.toBeInstanceOf(AiPausedError);
    expect(ai.calls).toHaveLength(0);
  });

  it("plafond mensuel atteint : aucun appel", async () => {
    ai.overBudget = true;
    await expect(generateCategoryImage({ categoryId: "cat-1", name: "Outillage", status: "PENDING" })).rejects.toMatchObject({ kind: "budget" });
    expect(ai.calls).toHaveLength(0);
  });

  it("erreur OpenAI : génération tracée FAILED, aucun fichier, message pour l'admin", async () => {
    ai.fail = new Error("panne");
    const before = categoryFiles();
    const error = await generateCategoryImage({ categoryId: "cat-1", name: "Outillage", status: "PENDING" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiError);
    expect((error as AiError).message).toMatch(/Réessayez/);
    expect(db.generations).toEqual([expect.objectContaining({ status: "FAILED", type: "IMAGE_CATEGORY" })]);
    expect(categoryFiles()).toBe(before);
  });
});

describe("proposition (admin) : appliquée seulement avec « Enregistrer »", () => {
  it("identifiant valide → clé de l'image ; puis acceptée et rattachée à la catégorie", async () => {
    const image = await generateCategoryImage({ categoryId: null, name: "Jardin", status: "PENDING" });
    expect(await pendingCategoryImageKey(image.generationId)).toBe(image.key);
    await acceptCategoryImage(image.generationId, "cat-9");
    expect(db.generations[0]).toMatchObject({ status: "ACCEPTED", categoryId: "cat-9" });
    expect(await pendingCategoryImageKey(image.generationId)).toBeNull(); // déjà utilisée
  });

  it("identifiant inventé, autre type, refusée ou trop ancienne → null", async () => {
    expect(await pendingCategoryImageKey("00000000-0000-7000-8000-999999999999")).toBeNull();
    db.generations.push({ id: "g-scene", type: "IMAGE_SCENE", status: "PENDING", categoryId: null, output: { imageKey: "categories/x" }, createdAt: new Date() });
    expect(await pendingCategoryImageKey("g-scene")).toBeNull();
    db.generations.push({ id: "g-old", type: "IMAGE_CATEGORY", status: "PENDING", categoryId: null, output: { imageKey: "categories/y" }, createdAt: new Date(Date.now() - 25 * 3600_000) });
    expect(await pendingCategoryImageKey("g-old")).toBeNull();
    db.generations.push({ id: "g-path", type: "IMAGE_CATEGORY", status: "PENDING", categoryId: null, output: { imageKey: "products/autre" }, createdAt: new Date() });
    expect(await pendingCategoryImageKey("g-path")).toBeNull(); // jamais un fichier hors du dossier des catégories
  });

  it("proposition écartée : refusée et fichiers supprimés ; une image enregistrée n'est jamais supprimée", async () => {
    const dropped = await generateCategoryImage({ categoryId: null, name: "Jardin", status: "PENDING" });
    await discardCategoryImage(dropped.generationId);
    expect(db.generations[0]).toMatchObject({ status: "REJECTED" });
    expect(onDisk(dropped.key)).toBe(false);

    const kept = await generateCategoryImage({ categoryId: "cat-1", name: "Outillage", status: "PENDING" });
    await acceptCategoryImage(kept.generationId, "cat-1");
    await discardCategoryImage(kept.generationId); // déjà acceptée : rien
    expect(onDisk(kept.key)).toBe(true);
  });

  it("propositions abandonnées depuis plus de 24 h : purgées", async () => {
    const stale = await generateCategoryImage({ categoryId: null, name: "Jardin", status: "PENDING" });
    const fresh = await generateCategoryImage({ categoryId: null, name: "Jardin", status: "PENDING" });
    db.generations[0]!.createdAt = new Date(Date.now() - 25 * 3600_000);
    expect(await purgeStaleCategoryImages()).toBe(1);
    expect(onDisk(stale.key)).toBe(false);
    expect(onDisk(fresh.key)).toBe(true);
  });
});

describe("image automatique (nouvelle catégorie, images manquantes)", () => {
  it("catégorie sans image : générée et appliquée directement", async () => {
    const result = await autoGenerateCategoryImage("cat-1");
    expect(result.status).toBe("generated");
    expect(db.categories[0]!.imageKey).toBe(result.status === "generated" ? result.key : "");
    expect(db.generations[0]).toMatchObject({ status: "ACCEPTED", categoryId: "cat-1" });
  });

  it("catégorie qui a déjà une image : jamais remplacée, aucun appel", async () => {
    db.categories[0]!.imageKey = "categories/existante";
    expect(await autoGenerateCategoryImage("cat-1")).toEqual({ status: "skipped", reason: "image déjà définie" });
    expect(ai.calls).toHaveLength(0);
  });

  it("IA en pause : rien", async () => {
    ai.enabled = false;
    expect(await autoGenerateCategoryImage("cat-1")).toMatchObject({ status: "skipped" });
    expect(ai.calls).toHaveLength(0);
  });

  it("image choisie par l'admin pendant la génération : la sienne est gardée, la générée supprimée", async () => {
    const original = db.categories[0]!;
    const proxy = new Proxy(original, {
      get(target, prop) {
        // L'admin enregistre une image juste après la lecture de la catégorie.
        if (prop === "imageKey" && ai.calls.length > 0) return "categories/choisie";
        return Reflect.get(target, prop);
      },
    });
    db.categories[0] = proxy;
    const result = await autoGenerateCategoryImage("cat-1");
    expect(result).toEqual({ status: "skipped", reason: "image choisie entre-temps" });
    const key = (db.generations[0]!.output as { imageKey: string }).imageKey;
    expect(onDisk(key)).toBe(false);
  });
});
