import { describe, expect, it } from "vitest";
import { appendToOrder, DRAFT_SLOTS, EXTRA_SLOTS, initialDraftOrder, makeMainInOrder, moveInOrder, normalizeOrder, type DraftSlot } from "./draft-order";

const all = new Set<DraftSlot>(["original", "studio", "ai-0", "ai-1"]);

describe("ordre des photos du brouillon", () => {
  it("ajout dans l'ordre de sélection, sans doublon, 3 au maximum", () => {
    expect(appendToOrder(["studio"], ["ai-1", "ai-0"])).toEqual(["studio", "ai-1", "ai-0"]);
    expect(appendToOrder(["studio", "ai-1"], ["ai-1", "ai-0"])).toEqual(["studio", "ai-1", "ai-0"]);
    expect(appendToOrder(["studio", "original", "ai-0"], ["ai-1"])).toEqual(["studio", "original", "ai-0"]);
    expect(appendToOrder([], ["ai-0"])).toEqual(["ai-0"]);
  });

  it("ordre initial : uniquement les images IA si l'IA a réussi, sinon fond blanc (sinon photo d'origine)", () => {
    expect(initialDraftOrder("studio", ["ai-0"])).toEqual(["ai-0"]);
    expect(initialDraftOrder("studio", ["ai-0", "ai-1"])).toEqual(["ai-0", "ai-1"]);
    expect(initialDraftOrder("studio", [])).toEqual(["studio"]);
    expect(initialDraftOrder("original", [])).toEqual(["original"]);
  });

  it("plus aucun montage parmi les photos générées par l'IA (déplacés dans la section Photos)", () => {
    expect(EXTRA_SLOTS).toEqual(["ai-0", "ai-1"]);
    expect(DRAFT_SLOTS.some((slot) => slot.startsWith("montage"))).toBe(false);
  });

  it("réordonner et choisir la principale", () => {
    expect(moveInOrder(["studio", "ai-0", "ai-1"], "ai-1", -1)).toEqual(["studio", "ai-1", "ai-0"]);
    expect(moveInOrder(["studio", "ai-0"], "studio", -1)).toEqual(["studio", "ai-0"]);
    expect(moveInOrder(["studio", "ai-0"], "ai-0", 1)).toEqual(["studio", "ai-0"]);
    expect(makeMainInOrder(["studio", "ai-0", "ai-1"], "ai-1")).toEqual(["ai-1", "studio", "ai-0"]);
  });

  it("serveur : ignore les emplacements inconnus / non générés et les doublons", () => {
    expect(normalizeOrder(["ai-1", "ai-1", "montage-table" as DraftSlot, "studio"], all)).toEqual(["ai-1", "studio"]);
    expect(normalizeOrder(["ai-0", "ai-1", "studio", "original"], all)).toEqual(["ai-0", "ai-1", "studio"]);
    expect(normalizeOrder([], all)).toEqual([]);
    // Photos ajoutées à la main : emplacements réservés conservés (plusieurs possibles), 3 au total.
    expect(normalizeOrder(["upload", "ai-0", "upload"], all)).toEqual(["upload", "ai-0", "upload"]);
    expect(normalizeOrder(["upload", "upload", "upload", "ai-0"], all)).toEqual(["upload", "upload", "upload"]);
  });
});
