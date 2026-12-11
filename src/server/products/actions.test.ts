// « Enregistrer » un nouveau produit dont la catégorie a été proposée par l'IA : la catégorie est créée SANS image
// (aucune génération automatique, image_key vide) — le magasin l'ajoute lui-même plus tard.
// Service, auth et cache simulés ; tout appel à la génération d'image de catégorie est espionné.
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  created: [] as { data: Record<string, unknown>; newCategory?: string }[],
  scheduled: [] as string[],
  generated: 0,
  corrections: [] as Record<string, unknown>[],
}));

vi.mock("@/server/auth/dal", () => ({ requireAdmin: async () => ({ id: "admin-1" }) }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("@/server/catalogue/cache", () => ({ invalidateCatalogue: () => {} }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/server/ai/category-corrections", () => ({
  recordCategoryCorrection: async (_db: unknown, c: Record<string, unknown>) => void state.corrections.push(c),
}));
vi.mock("./images-service", () => ({ applyPendingRotations: async () => ({ rotated: 0, errors: [] }) }));
vi.mock("./service", () => ({
  createProduct: async (data: Record<string, unknown>, newCategory?: string) => {
    state.created.push({ data, newCategory });
    // Identifiant de la catégorie créée inclus (comme l'ancien service) : l'action ne doit RIEN en faire.
    return { ok: true, message: `Produit « ${data.name} » créé.`, id: "p1", createdCategory: newCategory, createdCategoryId: "c-new" };
  },
  updateProduct: vi.fn(),
  deleteProduct: vi.fn(),
  setProductDirectOrder: vi.fn(),
  setProductFeatured: vi.fn(),
  setProductStatus: vi.fn(),
}));
// Si l'action déclenchait encore la génération, ces espions le verraient.
vi.mock("@/server/categories/auto-image", () => ({ scheduleCategoryImage: (id: string) => void state.scheduled.push(id) }));
vi.mock("@/server/categories/image-ai", () => ({
  generateCategoryImage: async () => void state.generated++,
  autoGenerateCategoryImage: async () => void state.generated++,
}));

import { saveProduct } from "./actions";

function form(fields: Record<string, string>) {
  const data = new FormData();
  const base = { id: "", name: "Sécateur de jardin", slug: "", description: "", reference: "", brand: "", categoryId: "", status: "DRAFT", price: "", variantLabel: "", variants: "[]" };
  for (const [key, value] of Object.entries({ ...base, ...fields })) data.set(key, value);
  return data;
}

beforeEach(() => Object.assign(state, { created: [], scheduled: [], generated: 0, corrections: [] }));

describe("nouvelle catégorie créée avec un produit (IA)", () => {
  it("produit et catégorie créés, AUCUNE image de catégorie générée ni programmée", async () => {
    const result = await saveProduct(undefined, form({ newCategoryName: "Jardinage" }));
    expect(result).toMatchObject({ ok: true, createdCategory: "Jardinage" });
    expect(state.created).toEqual([expect.objectContaining({ newCategory: "Jardinage" })]);
    expect(state.scheduled).toEqual([]);
    expect(state.generated).toBe(0);
  });

  it("le message ne parle pas de génération d'image", async () => {
    const result = await saveProduct(undefined, form({ newCategoryName: "Jardinage" }));
    expect(result?.message).not.toMatch(/image/i);
  });
});

describe("apprentissage : catégorie proposée par l'IA non retenue à la création", () => {
  const AI = "11111111-1111-7111-8111-111111111111";
  const CHOSEN = "22222222-2222-7222-8222-222222222222";
  it("le magasin choisit une autre catégorie que celle proposée → correction mémorisée (proposée → choisie)", async () => {
    await saveProduct(undefined, form({ name: "Agrafes Uni Guard 131/6", categoryId: CHOSEN, aiCategorySuggestion: AI }));
    expect(state.corrections).toEqual([{ productId: "p1", productName: "Agrafes Uni Guard 131/6", categoryId: CHOSEN, previousCategoryId: AI, source: "AI_SUGGESTION" }]);
  });
  it("catégorie proposée gardée, ou aucune proposition : rien n'est mémorisé", async () => {
    await saveProduct(undefined, form({ categoryId: AI, aiCategorySuggestion: AI }));
    await saveProduct(undefined, form({ categoryId: CHOSEN, aiCategorySuggestion: "" }));
    await saveProduct(undefined, form({ categoryId: CHOSEN, aiCategorySuggestion: "n'importe quoi" }));
    expect(state.corrections).toEqual([]);
  });
  it("nouvelle catégorie proposée : créée (suivie) → rien ; remplacée par une existante → correction (précédente inconnue)", async () => {
    await saveProduct(undefined, form({ newCategoryName: "Jardinage", aiCategorySuggestion: "new" }));
    expect(state.corrections).toEqual([]);
    await saveProduct(undefined, form({ categoryId: CHOSEN, aiCategorySuggestion: "new" }));
    expect(state.corrections).toEqual([expect.objectContaining({ categoryId: CHOSEN, previousCategoryId: null, source: "AI_SUGGESTION" })]);
  });
});

