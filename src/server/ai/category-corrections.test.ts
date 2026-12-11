// Apprentissage de la catégorisation : ressemblance « nette » entre un nouveau produit et un produit corrigé, la plus
// récente gagne ; lecture dédoublonnée ; enregistrement (rien si inchangé) et limite de taille. Base simulée.
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rows: [] as { productName: string; categoryId: string; createdAt: Date }[], created: [] as Record<string, unknown>[], deleted: 0, kept: 500 }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    categoryCorrection: {
      findMany: async ({ skip }: { skip?: number }) => (skip !== undefined ? db.rows.slice(skip, skip + 1) : db.rows),
    },
  },
}));

import { correctionFor, correctionKey, recentCorrections, recordCategoryCorrection, type CategoryCorrectionEntry } from "./category-corrections";

const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, 0, n));
const entry = (productName: string, categoryId: string, n = 0): CategoryCorrectionEntry => ({ productName, categoryId, at: at(n) });

beforeEach(() => Object.assign(db, { rows: [], created: [], deleted: 0 }));

describe("ressemblance avec un produit corrigé", () => {
  const corrections = [entry("Agrafes Uni Guard 131/6 mm (5 000 pièces)", "outillage", 3)];
  it("même produit (autre ordre, pluriel, accents, quantité) → correction appliquée", () => {
    expect(correctionFor("Uni Guard agrafe 131/6 — boîte de 5000", corrections)?.categoryId).toBe("outillage");
  });
  it("même type + au moins 2 mots communs (autre référence de la même gamme) → appliquée", () => {
    expect(correctionFor("Agrafes Uni Guard 53/8 mm", corrections)?.categoryId).toBe("outillage");
  });
  it("simple famille ou autre produit → PAS appliquée (l'IA garde la main)", () => {
    expect(correctionFor("Agrafeuse murale Uni Guard", corrections)).toBeNull(); // autre type d'objet
    expect(correctionFor("Agrafes Rapid 26/6", corrections)).toBeNull(); // même type, 1 seul mot commun
    expect(correctionFor("Pinceau plat 40 mm", corrections)).toBeNull();
    expect(correctionFor("", corrections)).toBeNull();
  });
  it("plusieurs corrections pour le même produit : la PLUS RÉCENTE (1re de la liste) l'emporte", () => {
    const list = [entry("Brosse métallique à main", "abrasifs", 9), entry("Brosse métallique à main", "outillage", 1)];
    expect(correctionFor("Brosse métallique à main, monture bois", list)?.categoryId).toBe("abrasifs");
  });
  it("une ressemblance plus forte l'emporte sur une plus récente mais plus vague", () => {
    const list = [entry("Brosse métallique laiton à manche", "entretien", 9), entry("Brosse métallique à main monture bois", "outillage", 1)];
    expect(correctionFor("Brosse métallique à main, monture bois", list)?.categoryId).toBe("outillage");
  });
  it("clé de produit : mots significatifs triés", () => {
    expect(correctionKey("Agrafes Uni Guard")).toBe(correctionKey("uni GUARD agrafe"));
  });
});

describe("lecture des corrections récentes", () => {
  it("une par produit (la plus récente), dans l'ordre, limitée", async () => {
    db.rows = [
      { productName: "Brosse métallique à main", categoryId: "abrasifs", createdAt: at(9) },
      { productName: "Agrafes Uni Guard", categoryId: "outillage", createdAt: at(8) },
      { productName: "brosse METALLIQUE à main", categoryId: "outillage", createdAt: at(1) }, // plus ancienne : ignorée
    ];
    expect((await recentCorrections()).map((c) => [c.productName, c.categoryId])).toEqual([
      ["Brosse métallique à main", "abrasifs"],
      ["Agrafes Uni Guard", "outillage"],
    ]);
    expect(await recentCorrections(1)).toHaveLength(1);
  });
});

describe("enregistrement", () => {
  const tx = () => ({
    categoryCorrection: {
      create: async ({ data }: { data: Record<string, unknown> }) => void db.created.push(data),
      findMany: async ({ skip }: { skip: number }) => (db.kept > skip ? [{ createdAt: at(0) }] : []),
      deleteMany: async () => void db.deleted++,
    },
  });
  it("catégorie changée : correction enregistrée (nom, catégorie finale, précédente, origine)", async () => {
    db.kept = 10;
    expect(await recordCategoryCorrection(tx() as never, { productId: "p1", productName: "  Agrafes 131/6 ", categoryId: "outillage", previousCategoryId: "quincaillerie", source: "EDIT" })).toBe(true);
    expect(db.created).toEqual([{ productId: "p1", productName: "Agrafes 131/6", categoryId: "outillage", previousCategoryId: "quincaillerie", source: "EDIT" }]);
    expect(db.deleted).toBe(0);
  });
  it("catégorie inchangée : rien n'est enregistré", async () => {
    expect(await recordCategoryCorrection(tx() as never, { productId: "p1", productName: "X", categoryId: "a", previousCategoryId: "a", source: "EDIT" })).toBe(false);
    expect(db.created).toEqual([]);
  });
  it("au-delà de 500 corrections : les plus anciennes sont supprimées", async () => {
    db.kept = 501;
    await recordCategoryCorrection(tx() as never, { productId: null, productName: "X", categoryId: "a", previousCategoryId: null, source: "AI_SUGGESTION" });
    expect(db.deleted).toBe(1);
  });
});
