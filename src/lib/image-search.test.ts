import { describe, expect, it } from "vitest";
import { cleanKeywords, IMAGE_SEARCH_MAX_KEYWORDS } from "./image-search";

describe("cleanKeywords", () => {
  it("garde les mots utiles, dans l'ordre, sans doublon (accents et casse ignorés)", () => {
    expect(cleanKeywords(["Perceuse", "perceuse", "Outillage", "électrique", "ELECTRIQUE", "bleu"])).toEqual(["Perceuse", "Outillage", "électrique", "bleu"]);
  });
  it("retire ponctuation, symboles et textes trop courts ; coupe à 40 caractères", () => {
    expect(cleanKeywords(["  scie ; DROP TABLE products -- ", "a", "", "%_", "x".repeat(80)])).toEqual(["scie DROP TABLE products --".slice(0, 28), "x".repeat(40)]);
  });
  it("au plus 6 mots-clés", () => {
    expect(cleanKeywords(Array.from({ length: 20 }, (_, i) => `mot${i}`))).toHaveLength(IMAGE_SEARCH_MAX_KEYWORDS);
  });
  it("ignore ce qui n'est pas une liste de textes", () => {
    expect(cleanKeywords(null)).toEqual([]);
    expect(cleanKeywords("perceuse")).toEqual([]);
    expect(cleanKeywords([1, null, {}, "ok!"])).toEqual(["ok"]);
  });
});
