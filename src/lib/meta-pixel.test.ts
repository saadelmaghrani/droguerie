import { describe, expect, it } from "vitest";
import { activePixelId, LEAD_DEBOUNCE_MS, parsePixelId, pixelEventId, shouldTrackLead, whatsappLeadParams } from "./meta-pixel";

describe("Meta Pixel", () => {
  it("accepte un identifiant numérique (espaces retirés)", () => {
    expect(parsePixelId("123456789012345")).toEqual({ ok: true, value: "123456789012345" });
    expect(parsePixelId(" 1234 5678 9012 345 ")).toEqual({ ok: true, value: "123456789012345" });
  });

  it("vide = pas de Pixel, sans erreur", () => {
    expect(parsePixelId("")).toEqual({ ok: true, value: null });
    expect(parsePixelId(null)).toEqual({ ok: true, value: null });
  });

  it("refuse lettres, code collé ou longueur anormale", () => {
    for (const bad of ["abc", "12345", "fbq('init', '123456789012345')", "123456789012345678901", "<script>"]) {
      expect(parsePixelId(bad).ok).toBe(false);
    }
  });

  it("chargé seulement si activé ET valide", () => {
    expect(activePixelId(true, "123456789012345")).toBe("123456789012345");
    expect(activePixelId(false, "123456789012345")).toBeNull();
    expect(activePixelId(true, "")).toBeNull();
    expect(activePixelId(true, "pas-un-id")).toBeNull();
  });
});

describe("Lead WhatsApp", () => {
  const product = { path: "/produits/seau-10-l", id: "p1", name: "Seau 10 L", category: "Entretien" };

  it("clic sur la fiche du produit : méthode, page et produit", () => {
    expect(whatsappLeadParams("/produits/seau-10-l", product)).toEqual({
      method: "whatsapp",
      page: "/produits/seau-10-l",
      content_ids: ["p1"],
      content_name: "Seau 10 L",
      content_category: "Entretien",
      content_type: "product",
    });
  });

  it("clic ailleurs (accueil, pied de page, autre fiche) : sans produit", () => {
    expect(whatsappLeadParams("/", product)).toEqual({ method: "whatsapp", page: "/" });
    expect(whatsappLeadParams("/produits/autre", product)).toEqual({ method: "whatsapp", page: "/produits/autre" });
    expect(whatsappLeadParams("/produits/seau-10-l", null)).toEqual({ method: "whatsapp", page: "/produits/seau-10-l" });
  });

  it("anti-doublon : même lien ignoré pendant LEAD_DEBOUNCE_MS, autre lien ou délai passé acceptés", () => {
    const last = { href: "https://wa.me/212600000000", at: 10_000 };
    expect(shouldTrackLead(null, last.href, 10_000)).toBe(true);
    expect(shouldTrackLead(last, last.href, 10_000 + LEAD_DEBOUNCE_MS - 1)).toBe(false);
    expect(shouldTrackLead(last, last.href, 10_000 + LEAD_DEBOUNCE_MS)).toBe(true);
    expect(shouldTrackLead(last, "https://wa.me/212611111111", 10_001)).toBe(true);
  });

  it("eventID unique et préfixé", () => {
    let n = 0;
    const id = () => pixelEventId("lead", () => `x${++n}`);
    expect(id()).toBe("lead-x1");
    expect(id()).not.toBe(id());
    expect(pixelEventId("lead")).toMatch(/^lead-[0-9a-f-]{36}$/);
  });
});
