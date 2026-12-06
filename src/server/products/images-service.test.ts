// Photos d'un produit existant : une écriture n'a lieu que si la photo n'a pas changé entre la lecture et
// l'enregistrement (autre onglet, double clic) — sinon message clair, aucun fichier orphelin, aucune photo cassée.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { id: string; productId: string; position: number; storageKey: string; originalStorageKey: string | null; width: number; height: number };
const db = vi.hoisted(() => ({ rows: [] as Row[], deleted: [] as string[], files: new Set<string>(), changeBeforeWrite: null as null | (() => void) }));

vi.mock("@/lib/prisma", () => {
  const match = (row: Row, where: Partial<Row>) => Object.entries(where).every(([k, v]) => row[k as keyof Row] === v);
  const productImage = {
    findUnique: async ({ where }: { where: { id: string } }) => {
      const row = db.rows.find((r) => r.id === where.id);
      return row ? { ...row } : null; // copie, comme Prisma
    },
    findMany: async ({ where }: { where: { productId: string; position: { gt: number } } }) =>
      db.rows.filter((r) => r.productId === where.productId && r.position > where.position.gt).sort((a, b) => a.position - b.position),
    updateMany: async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) => {
      db.changeBeforeWrite?.();
      const rows = db.rows.filter((r) => match(r, where));
      rows.forEach((r) => Object.assign(r, data));
      return { count: rows.length };
    },
    deleteMany: async ({ where }: { where: Partial<Row> }) => {
      db.changeBeforeWrite?.();
      const before = db.rows.length;
      db.rows = db.rows.filter((r) => !match(r, where));
      return { count: before - db.rows.length };
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => Object.assign(db.rows.find((r) => r.id === where.id)!, data),
  };
  return { prisma: { productImage, $transaction: async (fn: (tx: unknown) => unknown) => fn({ productImage }) } };
});
vi.mock("@/server/media/images", () => ({
  deleteImageFiles: async (key: string) => void db.deleted.push(key),
  rotateStoredImage: vi.fn(),
}));
vi.mock("@/server/media/storage", () => ({
  localStorage: { read: async (file: string) => (db.files.has(file) ? (await import("sharp")).default({ create: { width: 300, height: 200, channels: 3, background: "#fff" } }).webp().toBuffer() : null) },
}));

import { deleteProductImage, replaceProductImage, restoreOriginalImage } from "./images-service";

const photo = (over: Partial<Row> = {}): Row => ({ id: "i1", productId: "p", position: 0, storageKey: "products/p/a", originalStorageKey: null, width: 800, height: 800, ...over });
const fresh = { key: "products/p/new", width: 800, height: 600 };

beforeEach(() => {
  db.rows = [photo()];
  db.deleted = [];
  db.files = new Set();
  db.changeBeforeWrite = null;
});

describe("remplacer une photo", () => {
  it("cas normal : nouvelle photo enregistrée, anciens fichiers supprimés", async () => {
    expect(await replaceProductImage("i1", fresh)).toMatchObject({ ok: true });
    expect(db.rows[0]!.storageKey).toBe("products/p/new");
    expect(db.deleted).toEqual(["products/p/a"]);
  });

  it("photo modifiée entre-temps (autre onglet) : rien n'est écrasé, les nouveaux fichiers sont supprimés", async () => {
    db.changeBeforeWrite = () => (db.rows[0]!.storageKey = "products/p/autre");
    expect(await replaceProductImage("i1", fresh)).toEqual({ ok: false, message: expect.stringMatching(/modifiée entre-temps/) });
    expect(db.rows[0]!.storageKey).toBe("products/p/autre");
    expect(db.deleted).toEqual(["products/p/new"]);
  });

  it("photo supprimée entre-temps : message clair (pas d'erreur 500), nouveaux fichiers supprimés", async () => {
    db.changeBeforeWrite = () => (db.rows = []);
    expect(await replaceProductImage("i1", fresh)).toMatchObject({ ok: false });
    expect(db.deleted).toEqual(["products/p/new"]);
  });
});

describe("supprimer une photo", () => {
  it("double clic / autre onglet : la 2e suppression ne lève pas d'erreur et ne supprime aucun fichier", async () => {
    db.changeBeforeWrite = () => (db.rows = []);
    expect(await deleteProductImage("i1")).toMatchObject({ ok: false });
    expect(db.deleted).toEqual([]);
  });

  it("cas normal : photo retirée, suivantes resserrées, fichiers supprimés", async () => {
    db.rows.push(photo({ id: "i2", position: 1, storageKey: "products/p/b" }));
    expect(await deleteProductImage("i1")).toMatchObject({ ok: true });
    expect(db.rows).toEqual([expect.objectContaining({ id: "i2", position: 0 })]);
    expect(db.deleted).toEqual(["products/p/a"]);
  });
});

describe("revenir à la photo d'origine", () => {
  it("fichier d'origine introuvable : la photo actuelle est gardée (pas de photo cassée)", async () => {
    db.rows = [photo({ originalStorageKey: "products/p/orig" })];
    expect(await restoreOriginalImage("i1")).toMatchObject({ ok: false });
    expect(db.rows[0]!.storageKey).toBe("products/p/a");
    expect(db.deleted).toEqual([]);
  });

  it("cas normal : origine rétablie avec ses dimensions, photo studio supprimée", async () => {
    db.rows = [photo({ originalStorageKey: "products/p/orig" })];
    db.files.add("products/p/orig-orig.webp");
    expect(await restoreOriginalImage("i1")).toMatchObject({ ok: true });
    expect(db.rows[0]).toMatchObject({ storageKey: "products/p/orig", originalStorageKey: null, width: 300, height: 200 });
    expect(db.deleted).toEqual(["products/p/a"]);
  });

  it("photo pivotée entre-temps : rien n'est écrasé", async () => {
    db.rows = [photo({ originalStorageKey: "products/p/orig" })];
    db.files.add("products/p/orig-orig.webp");
    db.changeBeforeWrite = () => Object.assign(db.rows[0]!, { storageKey: "products/p/pivotee", originalStorageKey: "products/p/orig2" });
    expect(await restoreOriginalImage("i1")).toMatchObject({ ok: false });
    expect(db.rows[0]!.storageKey).toBe("products/p/pivotee");
    expect(db.deleted).toEqual([]);
  });
});
