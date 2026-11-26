import { describe, expect, it } from "vitest";
import { HOME_SECTIONS, moveHomeSection, normalizeHomeOrder } from "./home-sections";

describe("ordre des sections de l'accueil", () => {
  it("par défaut : catégories, mis en avant, nouveautés", () => {
    expect(normalizeHomeOrder(undefined)).toEqual([...HOME_SECTIONS]);
    expect(normalizeHomeOrder([])).toEqual(["categories", "featured", "newArrivals"]);
  });

  it("garde l'ordre choisi (tableau en base ou texte du formulaire)", () => {
    expect(normalizeHomeOrder(["newArrivals", "categories", "featured"])).toEqual(["newArrivals", "categories", "featured"]);
    expect(normalizeHomeOrder("featured, newArrivals ,categories")).toEqual(["featured", "newArrivals", "categories"]);
  });

  it("valeur abîmée : inconnus et doublons retirés, manquants ajoutés à la fin", () => {
    expect(normalizeHomeOrder(["newArrivals", "newArrivals", "promo", ""])).toEqual(["newArrivals", "categories", "featured"]);
    expect(normalizeHomeOrder("n'importe quoi")).toEqual([...HOME_SECTIONS]);
    expect(normalizeHomeOrder(42)).toEqual([...HOME_SECTIONS]);
  });

  it("monter / descendre, sans effet aux extrémités", () => {
    const order = normalizeHomeOrder(undefined);
    expect(moveHomeSection(order, "newArrivals", -1)).toEqual(["categories", "newArrivals", "featured"]);
    expect(moveHomeSection(order, "categories", 1)).toEqual(["featured", "categories", "newArrivals"]);
    expect(moveHomeSection(order, "categories", -1)).toEqual(order);
    expect(moveHomeSection(order, "newArrivals", 1)).toEqual(order);
  });
});
