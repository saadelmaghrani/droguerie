// Catégories : nettoyage des anciens fichiers APRÈS l'enregistrement (au mieux) et création automatique verrouillée.
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  category: { id: "c1", name: "Outillage", slug: "outillage", imageKey: "categories/ancienne" as string | null },
  failDelete: false,
  deleted: [] as string[],
  calls: [] as string[],
  created: [] as Record<string, unknown>[],
  existing: [] as { id: string; name: string; slug: string }[],
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    category: {
      findUnique: async () => ({ imageKey: db.category.imageKey }),
      findFirst: async () => null,
      update: async ({ data }: { data: { imageKey?: string | null } }) => {
        if (data.imageKey !== undefined) db.category.imageKey = data.imageKey;
      },
    },
    whatsappNumber: { findUnique: async () => null },
  },
}));
vi.mock("@/server/media/images", () => ({
  deleteImageFiles: async (key: string) => {
    if (db.failDelete) throw Object.assign(new Error("EACCES"), { code: "EACCES" });
    db.deleted.push(key);
  },
}));

import { findOrCreateCategory, updateCategory } from "./service";

const input = { name: "Outillage", slug: "outillage", description: null, icon: null, whatsappNumberId: null, isActive: true };

beforeEach(() => {
  db.category.imageKey = "categories/ancienne";
  db.failDelete = false;
  db.deleted = [];
  db.calls = [];
  db.created = [];
  db.existing = [];
});

describe("modifier l'image d'une catégorie", () => {
  it("ancienne image supprimée après l'enregistrement", async () => {
    expect(await updateCategory("c1", { ...input, imageKey: "categories/nouvelle" })).toMatchObject({ ok: true });
    expect(db.category.imageKey).toBe("categories/nouvelle");
    expect(db.deleted).toEqual(["categories/ancienne"]);
  });

  it("suppression de l'ancienne image impossible (droits) : l'enregistrement reste réussi, la nouvelle image est gardée", async () => {
    db.failDelete = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await updateCategory("c1", { ...input, imageKey: "categories/nouvelle" })).toMatchObject({ ok: true, id: "c1" });
    expect(db.category.imageKey).toBe("categories/nouvelle");
  });
});

describe("catégorie créée automatiquement (IA)", () => {
  const tx = () => ({
    $executeRaw: async (strings: TemplateStringsArray) => void db.calls.push(strings.join("?")),
    category: {
      findMany: async () => (db.calls.push("findMany"), db.existing),
      aggregate: async () => ({ _max: { sortOrder: 3 } }),
      create: async ({ data }: { data: { name: string } }) => (db.created.push(data), { id: "new", name: data.name }),
    },
  });

  it("verrou pris AVANT la recherche des catégories existantes (deux créations simultanées : la 2e réutilise la 1re)", async () => {
    await findOrCreateCategory(tx() as never, "Jardinage");
    expect(db.calls[0]).toMatch(/pg_advisory_xact_lock/);
    expect(db.calls[1]).toBe("findMany");
    expect(db.created).toEqual([expect.objectContaining({ name: "Jardinage", sortOrder: 4 })]);
  });

  it("créée SANS image (champ vide, à ajouter plus tard par le magasin)", async () => {
    await findOrCreateCategory(tx() as never, "Jardinage");
    expect(db.created[0]).not.toHaveProperty("imageKey");
  });

  it("catégorie équivalente existante (trait d'union) : réutilisée, rien n'est créé", async () => {
    db.existing = [{ id: "e1", name: "Électroménager", slug: "electromenager" }];
    expect(await findOrCreateCategory(tx() as never, "Électro-ménager")).toEqual({ id: "e1", name: "Électroménager", created: false });
    expect(db.created).toEqual([]);
  });
});
