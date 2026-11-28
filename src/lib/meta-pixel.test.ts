import { describe, expect, it } from "vitest";
import {
  activePixelIds,
  LEAD_DEBOUNCE_MS,
  MAX_META_PIXELS,
  normalizePixelList,
  parsePixelId,
  PIXEL_LABEL_MAX,
  pixelEventId,
  shouldTrackLead,
  validatePixelList,
  whatsappLeadParams,
} from "./meta-pixel";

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

});

describe("Plusieurs Pixels", () => {
  const A = "123456789012345";
  const B = "987654321098765";
  const px = (id: string, active = true, label = "") => ({ id, label, active });

  it("chargés : interrupteur général activé, puis seulement les Pixels actifs et valides, sans doublon", () => {
    expect(activePixelIds(true, [px(A), px(B)])).toEqual([A, B]);
    expect(activePixelIds(false, [px(A), px(B)])).toEqual([]);
    expect(activePixelIds(true, [px(A, false), px(B)])).toEqual([B]);
    expect(activePixelIds(true, [px(A), px(A), px("pas-un-id"), px("")])).toEqual([A]);
    expect(activePixelIds(true, [])).toEqual([]);
  });

  it("validation : liste correcte (identifiants nettoyés, libellés coupés des espaces)", () => {
    expect(validatePixelList([{ id: " 1234 5678 9012 345 ", label: " Agence ", active: true }, { id: B, label: "", active: false }])).toEqual({
      ok: true,
      value: [px(A, true, "Agence"), px(B, false)],
    });
    expect(validatePixelList([])).toEqual({ ok: true, value: [] });
  });

  it("validation : erreurs par ligne (vide, invalide, doublon, libellé trop long)", () => {
    const result = validatePixelList([px(A), px(""), px("abc"), px(A), px(B, true, "x".repeat(PIXEL_LABEL_MAX + 1))]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.rows).map(Number)).toEqual([1, 2, 3, 4]);
    expect(result.rows[1]).toMatch(/Renseignez/);
    expect(result.rows[2]).toMatch(/invalide/);
    expect(result.rows[3]).toMatch(/déjà/);
    expect(result.rows[4]).toMatch(/Libellé/);
    expect(result.error).toBe("4 Pixels sont à corriger.");
  });

  it("validation : format inattendu ou trop de Pixels refusés", () => {
    expect(validatePixelList("123").ok).toBe(false);
    expect(validatePixelList(Array.from({ length: MAX_META_PIXELS + 1 }, (_, i) => px(String(1_000_000_000_000 + i)))).ok).toBe(false);
  });

  it("lecture tolérante de la base (jamais d'erreur)", () => {
    expect(normalizePixelList(null)).toEqual([]);
    expect(normalizePixelList("x")).toEqual([]);
    expect(normalizePixelList([{ id: A, label: "Magasin", active: true }, { id: B }, { label: "sans id" }, null, 42])).toEqual([
      px(A, true, "Magasin"),
      px(B, true),
    ]);
    expect(normalizePixelList([{ id: A, active: false }])).toEqual([px(A, false)]);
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
