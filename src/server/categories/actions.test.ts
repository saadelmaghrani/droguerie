// Formulaire de catégorie : image proposée par l'IA appliquée seulement avec « Enregistrer » (identifiant
// revérifié), génération automatique à la création d'une catégorie sans image, bouton « Générer avec l'IA ».
// Service, IA et stockage simulés.
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  saved: [] as { id?: string; data: Record<string, unknown> }[],
  serviceFails: false,
  pending: new Map<string, string>(),
  accepted: [] as [string, string][],
  scheduled: [] as string[],
  aiEnabled: true,
  deleted: [] as string[],
  generate: null as null | (() => Promise<unknown>),
}));

vi.mock("@/server/auth/dal", () => ({ requireAdmin: async () => ({ id: "admin-1" }) }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("@/server/catalogue/cache", () => ({ invalidateCatalogue: () => {} }));
vi.mock("@/server/ai/client", () => ({ isAiFeatureEnabled: async () => state.aiEnabled }));
vi.mock("./custom-icons", () => ({ createCustomIcon: vi.fn(), customIconExists: async () => true, deleteCustomIcon: vi.fn() }));
vi.mock("@/server/media/images", () => ({
  readUploadedFile: (value: unknown) => (value instanceof File ? { ok: true, file: value } : { ok: false, error: "Aucun fichier." }),
  processImage: async () => ({ ok: true, image: { key: "categories/envoyee", width: 800, height: 600 } }),
  deleteImageFiles: async (key: string) => void state.deleted.push(key),
}));
vi.mock("./service", () => {
  const save = (id?: string) => async (data: Record<string, unknown>) => {
    if (state.serviceFails) return { ok: false, message: "Ce nom est déjà utilisé.", field: "name" };
    state.saved.push({ id, data });
    return { ok: true, message: `Catégorie « ${data.name} » ${id ? "modifiée" : "créée"}.`, id: id ?? "11111111-1111-7111-8111-111111111111" };
  };
  return {
    createCategory: (data: Record<string, unknown>) => save()(data),
    updateCategory: (id: string, data: Record<string, unknown>) => save(id)(data),
    deleteCategory: vi.fn(),
    moveCategory: vi.fn(),
    setCategoryActive: vi.fn(),
  };
});
vi.mock("./image-ai", async () => {
  const { AiError } = await import("@/server/ai/errors");
  class AiPausedError extends Error {}
  return {
    AiPausedError,
    pendingCategoryImageKey: async (id: string) => state.pending.get(id) ?? null,
    acceptCategoryImage: async (id: string, categoryId: string) => void state.accepted.push([id, categoryId]),
    discardCategoryImage: vi.fn(),
    purgeStaleCategoryImages: async () => 0,
    generateCategoryImage: async () => {
      if (state.generate) return state.generate();
      throw new AiError("budget");
    },
  };
});
vi.mock("./auto-image", () => ({ scheduleCategoryImage: (id: string) => void state.scheduled.push(id) }));

import { generateCategoryImageAction, saveCategory } from "./actions";

const GEN = "22222222-2222-7222-8222-222222222222";
const CAT = "33333333-3333-7333-8333-333333333333";

function form(fields: Record<string, string | File>) {
  const data = new FormData();
  const base = { id: "", name: "Jardin", slug: "jardin", description: "", whatsappNumberId: "default", icon: "", isActive: "on", imageAction: "keep" };
  for (const [key, value] of Object.entries({ ...base, ...fields })) data.set(key, value);
  return data;
}

beforeEach(() => {
  Object.assign(state, { saved: [], serviceFails: false, pending: new Map(), accepted: [], scheduled: [], aiEnabled: true, deleted: [], generate: null });
});

describe("« Enregistrer » avec l'image proposée par l'IA", () => {
  it("proposition valide : image appliquée, génération acceptée et rattachée à la catégorie", async () => {
    state.pending.set(GEN, "categories/ia");
    const result = await saveCategory(undefined, form({ id: CAT, imageAction: "generated", imageGenerationId: GEN }));
    expect(result).toMatchObject({ ok: true });
    expect(state.saved[0]!.data.imageKey).toBe("categories/ia");
    expect(state.accepted).toEqual([[GEN, CAT]]);
  });

  it("identifiant inventé ou expiré : rien n'est enregistré, message sur le champ image", async () => {
    const result = await saveCategory(undefined, form({ id: CAT, imageAction: "generated", imageGenerationId: GEN }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { image: expect.stringMatching(/plus disponible/) } });
    expect(state.saved).toHaveLength(0);
    const forged = await saveCategory(undefined, form({ id: CAT, imageAction: "generated", imageGenerationId: "categories/../../.env" }));
    expect(forged).toMatchObject({ ok: false });
  });

  it("enregistrement refusé (nom en double) : la proposition de l'IA reste disponible (fichiers gardés)", async () => {
    state.pending.set(GEN, "categories/ia");
    state.serviceFails = true;
    expect(await saveCategory(undefined, form({ imageAction: "generated", imageGenerationId: GEN }))).toMatchObject({ ok: false });
    expect(state.deleted).toEqual([]);
    expect(state.accepted).toEqual([]);
  });

  it("fichier envoyé puis enregistrement refusé : fichiers de l'envoi supprimés (inchangé)", async () => {
    state.serviceFails = true;
    await saveCategory(undefined, form({ imageAction: "file", imageFile: new File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" }) }));
    expect(state.deleted).toEqual(["categories/envoyee"]);
  });
});

describe("image automatique d'une nouvelle catégorie", () => {
  it("création sans image, IA activée : génération programmée après la réponse, message adapté", async () => {
    const result = await saveCategory(undefined, form({}));
    expect(state.scheduled).toEqual(["11111111-1111-7111-8111-111111111111"]);
    expect(result).toMatchObject({ ok: true, message: expect.stringMatching(/image est en cours de génération/) });
  });

  it("IA en pause, image choisie, ou simple modification : aucune génération", async () => {
    state.aiEnabled = false;
    await saveCategory(undefined, form({}));
    state.aiEnabled = true;
    await saveCategory(undefined, form({ imageAction: "file", imageFile: new File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" }) }));
    await saveCategory(undefined, form({ imageAction: "remove" }));
    await saveCategory(undefined, form({ id: CAT }));
    expect(state.scheduled).toEqual([]);
  });
});

describe("bouton « Générer avec l'IA »", () => {
  it("renvoie la proposition (identifiant + aperçu), sans rien enregistrer", async () => {
    state.generate = async () => ({ generationId: GEN, key: "categories/ia", previewUrl: "/media/categories/ia-800.webp" });
    expect(await generateCategoryImageAction({ categoryId: "", name: "Jardin", description: "" })).toEqual({
      ok: true,
      generationId: GEN,
      previewUrl: "/media/categories/ia-800.webp",
    });
    expect(state.saved).toHaveLength(0);
  });

  it("nom manquant : message clair, aucun appel", async () => {
    expect(await generateCategoryImageAction({ categoryId: "", name: " ", description: "" })).toEqual({
      ok: false,
      message: "Saisissez d'abord le nom de la catégorie.",
    });
  });

  it("erreur IA : message pour le commerçant, solution manuelle adaptée aux catégories", async () => {
    const result = await generateCategoryImageAction({ categoryId: CAT, name: "Outillage", description: "" });
    expect(result).toMatchObject({ ok: false, message: expect.stringMatching(/plafond mensuel/) });
    expect(result.ok ? "" : result.message).toContain("choisir une image manuellement");
  });
});
