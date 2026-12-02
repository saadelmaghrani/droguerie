import { describe, expect, it } from "vitest";
import { MONTAGE_LABELS, montageFileName, montagesToCreate, parseMontageStyles } from "./montages";

describe("montages avec le produit d'origine (section Photos)", () => {
  it("décors reçus : valeurs connues seulement, sans doublon, ordre studio → table", () => {
    expect(parseMontageStyles(["table", "studio", "table"])).toEqual(["studio", "table"]);
    expect(parseMontageStyles(["ai", "../x", 3, null])).toEqual([]);
    expect(parseMontageStyles(["table"])).toEqual(["table"]);
  });
  it("jamais plus de montages que d'emplacements photo libres", () => {
    expect(montagesToCreate(["studio", "table"], 3)).toEqual(["studio", "table"]);
    expect(montagesToCreate(["table", "studio"], 1)).toEqual(["studio"]);
    expect(montagesToCreate(["table"], 1)).toEqual(["table"]);
    expect(montagesToCreate(["studio", "table"], 0)).toEqual([]);
    expect(montagesToCreate([], 3)).toEqual([]);
  });
  it("libellés et nom de fichier, sans mention de l'IA", () => {
    expect(montageFileName("table")).toBe("montage-table.webp");
    expect(Object.values(MONTAGE_LABELS).join(" ")).not.toMatch(/IA|AI/);
  });
});
