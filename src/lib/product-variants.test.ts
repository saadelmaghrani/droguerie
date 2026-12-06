import { describe, expect, it } from "vitest";
import { whatsappUrl } from "./phone";
import { formatPrice } from "./price";
import {
  cardPrice,
  cleanVariantOption,
  defaultVariantId,
  parseVariantsField,
  variantCountLabel,
  variantMessage,
  variantPublicPrice,
  VARIANTS_MAX,
} from "./product-variants";
import { DEFAULT_WHATSAPP_TEMPLATE, productWhatsappValues, renderWhatsappTemplate } from "./whatsapp-template";

const ID = "01a1ff60-4739-777b-a2ed-732048909ac0";

describe("saisie des variantes (admin)", () => {
  it("lignes validées dans l'ordre ; prix au format habituel ; lignes vides ignorées ; id conservé s'il est valide", () => {
    const raw = JSON.stringify([
      { id: ID, label: "  4×40   mm ", price: "12,50", inStock: true },
      { id: "pas-un-uuid", label: "5×50 mm", price: "", inStock: false },
      { id: null, label: "", price: "", inStock: true },
    ]);
    expect(parseVariantsField(raw)).toEqual({
      ok: true,
      variants: [
        { id: ID, label: "4×40 mm", price: 12.5, inStock: true },
        { id: null, label: "5×50 mm", price: null, inStock: false },
      ],
    });
    expect(parseVariantsField("")).toEqual({ ok: true, variants: [] });
  });
  it("refus : taille manquante, doublon (casse ignorée), prix invalide, trop de variantes, JSON illisible", () => {
    expect(parseVariantsField(JSON.stringify([{ label: "", price: "10" }]))).toMatchObject({ ok: false, error: expect.stringMatching(/saisissez la taille/) });
    expect(parseVariantsField(JSON.stringify([{ label: "1 L" }, { label: "1 l" }]))).toMatchObject({ ok: false, error: expect.stringMatching(/en double/) });
    expect(parseVariantsField(JSON.stringify([{ label: "1 L", price: "abc" }]))).toMatchObject({ ok: false, error: expect.stringMatching(/« 1 L » : Prix invalide/) });
    expect(parseVariantsField(JSON.stringify(Array.from({ length: VARIANTS_MAX + 1 }, (_, i) => ({ label: `T${i}` }))))).toMatchObject({ ok: false });
    expect(parseVariantsField("{oops")).toMatchObject({ ok: false });
    expect(parseVariantsField(JSON.stringify([{ label: "x".repeat(41) }]))).toMatchObject({ ok: false, error: expect.stringMatching(/40 caractères/) });
  });
  it("nom de l'option : facultatif, 30 caractères", () => {
    expect(cleanVariantOption("  Dimensions ")).toEqual({ ok: true, value: "Dimensions" });
    expect(cleanVariantOption("")).toEqual({ ok: true, value: null });
    expect(cleanVariantOption("x".repeat(31)).ok).toBe(false);
  });
});

describe("prix des variantes (site public)", () => {
  it("prix de la variante, sinon celui du produit ; jamais affiché si « Afficher le prix » est décoché", () => {
    expect(variantPublicPrice(15, { price: 10, showPrice: true })).toBe(15);
    expect(variantPublicPrice(null, { price: 10, showPrice: true })).toBe(10);
    expect(variantPublicPrice(15, { price: 10, showPrice: false })).toBeNull();
    expect(variantPublicPrice(null, { price: null, showPrice: true })).toBeNull();
  });
  it("carte catalogue : « À partir de » seulement si les prix diffèrent ; sans variante, comme avant", () => {
    expect(cardPrice(10, [])).toEqual({ price: 10, from: false });
    expect(cardPrice(null, [])).toEqual({ price: null, from: false });
    expect(cardPrice(10, [12, 12])).toEqual({ price: 12, from: false });
    expect(cardPrice(10, [15, 12, 20])).toEqual({ price: 12, from: true });
    expect(cardPrice(null, [null, 8])).toEqual({ price: 8, from: true });
    expect(cardPrice(null, [null, null])).toEqual({ price: null, from: false });
  });

  it("carte : le prix « À partir de » ne vient jamais d'une taille épuisée (sauf si toutes le sont)", () => {
    expect(cardPrice(null, [5, 8, 12], [false, true, true])).toEqual({ price: 8, from: true });
    expect(cardPrice(null, [5, 8], [false, false])).toEqual({ price: 5, from: true });
    expect(cardPrice(null, [null, 8], [true, true])).toEqual({ price: 8, from: true });
  });
  it("indicateur et variante par défaut (1re disponible)", () => {
    expect(variantCountLabel(3, null)).toBe("3 tailles");
    expect(variantCountLabel(2, "Contenance")).toBe("2 contenances");
    expect(variantCountLabel(4, "Dimensions")).toBe("4 dimensions");
    expect(defaultVariantId([{ id: "a", inStock: false }, { id: "b", inStock: true }])).toBe("b");
    expect(defaultVariantId([{ id: "a", inStock: false }])).toBe("a");
    expect(defaultVariantId([])).toBeNull();
  });
});

describe("message WhatsApp avec la variante choisie", () => {
  const product = { name: "Vis à bois inox", reference: "VIS-01", price: 12.5, categoryName: "Quincaillerie" };
  it("modèle par défaut : ligne « Taille : … » sous le nom ; sans variante, message identique à avant", () => {
    const withVariant = renderWhatsappTemplate(null, productWhatsappValues(product, "https://x.ma/produits/vis", "Droguerie", variantMessage(null, "4×40 mm")));
    expect(withVariant).toBe("Bonjour, je souhaite connaître le prix et la disponibilité de : Vis à bois inox (réf. VIS-01)\nTaille : 4×40 mm\nhttps://x.ma/produits/vis");
    const without = renderWhatsappTemplate(null, productWhatsappValues(product, "https://x.ma/produits/vis", "Droguerie"));
    expect(without).toBe("Bonjour, je souhaite connaître le prix et la disponibilité de : Vis à bois inox (réf. VIS-01)\nhttps://x.ma/produits/vis");
    expect(DEFAULT_WHATSAPP_TEMPLATE).toContain("{variant}");
  });
  it("modèle personnalisé sans {variant} : ligne ajoutée sous le nom du produit, seulement si une variante est choisie", () => {
    const template = "Salam {store_name}\nProduit : {product_name}\nPrix : {price}";
    expect(renderWhatsappTemplate(template, productWhatsappValues(product, null, "Atlas", variantMessage("Dimensions", "5×50 mm")))).toBe(
      `Salam Atlas\nProduit : Vis à bois inox\nDimensions : 5×50 mm\nPrix : ${formatPrice(12.5)}`,
    );
    expect(renderWhatsappTemplate(template, productWhatsappValues(product, null, "Atlas"))).toBe(`Salam Atlas\nProduit : Vis à bois inox\nPrix : ${formatPrice(12.5)}`);
    // Modèle sans {product_name} : en fin de message.
    expect(renderWhatsappTemplate("Bonjour", productWhatsappValues(product, null, "Atlas", "Taille : 1 L"))).toBe("Bonjour\nTaille : 1 L");
  });
  it("lien wa.me : variante encodée dans le texte prérempli", () => {
    const href = whatsappUrl("212600000000", renderWhatsappTemplate(null, productWhatsappValues(product, null, "D", variantMessage(null, "4×40 mm"))));
    expect(decodeURIComponent(href.split("?text=")[1]!)).toContain("\nTaille : 4×40 mm");
  });
});
