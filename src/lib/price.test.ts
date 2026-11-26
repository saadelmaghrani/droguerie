import { describe, expect, it } from "vitest";
import { formatPrice, parsePriceInput, priceMention, priceToInput, publicPrice } from "./price";

describe("prix", () => {
  it.each([
    ["1250", 1250],
    ["1 250", 1250],
    ["12,5", 12.5],
    ["12.50", 12.5],
    ["1.250,75", 1250.75],
    ["1,250.75", 1250.75],
    ["99 DH", 99],
    ["49,90 MAD", 49.9],
    ["0,10", 0.1],
  ])("lit la saisie « %s »", (raw, expected) => {
    expect(parsePriceInput(raw)).toEqual({ ok: true, value: expected });
  });

  it("vide → pas de prix", () => {
    expect(parsePriceInput("   ")).toEqual({ ok: true, value: null });
  });

  it.each(["abc", "12,345", "-5", "0", "0,00", "1e3", "10000000"])("refuse « %s »", (raw) => {
    expect(parsePriceInput(raw).ok).toBe(false);
  });

  it("format affiché : DH, séparateur français, espace insécable", () => {
    expect(formatPrice(1250)).toBe("1 250 DH");
    expect(formatPrice(49.9)).toBe("49,90 DH");
    expect(priceToInput(49.9)).toBe("49,90");
    expect(priceToInput(120)).toBe("120");
    expect(priceToInput(null)).toBe("");
  });

  it("descriptions Google : « Prix sur demande » seulement si aucun prix n'est affiché", () => {
    expect(priceMention(0, 12)).toBe("Prix sur demande via WhatsApp.");
    expect(priceMention(3, 12)).toBe("Prix affichés ou sur demande via WhatsApp.");
    expect(priceMention(12, 12)).toBe("Prix affichés, commande via WhatsApp.");
  });

  it("site public : prix seulement si affiché ET renseigné", () => {
    expect(publicPrice("49.90", true)).toBe(49.9);
    expect(publicPrice("49.90", false)).toBeNull();
    expect(publicPrice(null, true)).toBeNull();
    expect(publicPrice("0", true)).toBeNull(); // jamais « 0 DH »
    expect(publicPrice(undefined, false)).toBeNull();
  });
});
