// « Enregistrer » un nouveau produit dont la catégorie a été proposée par l'IA : la catégorie est créée SANS image
// (aucune génération automatique, image_key vide) — le magasin l'ajoute lui-même plus tard.
// Service, auth et cache simulés ; tout appel à la génération d'image de catégorie est espionné.
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  created: [] as { data: Record<string, unknown>; newCategory?: string }[],
  scheduled: [] as string[],
  generated: 0,
}));

vi.mock("@/server/auth/dal", () => ({ requireAdmin: async () => ({ id: "admin-1" }) }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("@/server/catalogue/cache", () => ({ invalidateCatalogue: () => {} }));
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

beforeEach(() => Object.assign(state, { created: [], scheduled: [], generated: 0 }));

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
