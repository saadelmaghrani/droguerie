import { describe, expect, it } from "vitest";
import { DEFAULT_WHATSAPP_TEMPLATE, renderWhatsappTemplate, unknownVariables } from "./whatsapp-template";
import { productWhatsappMessage } from "./product-visibility";

const full = { product_name: "Éponge x10", reference: "EP-10", price: "49,90 DH", category: "Entretien", product_url: "https://exemple.ma/produits/eponge", store_name: "Droguerie Atlas" };

describe("modèle de message WhatsApp", () => {
  it("sans modèle : message historique identique (secours)", () => {
    expect(renderWhatsappTemplate(null, { product_name: "Éponge x10" })).toBe("Bonjour, je souhaite connaître le prix et la disponibilité de : Éponge x10");
    expect(renderWhatsappTemplate("", full)).toBe(
      "Bonjour, je souhaite connaître le prix et la disponibilité de : Éponge x10 (réf. EP-10)\nhttps://exemple.ma/produits/eponge",
    );
    expect(productWhatsappMessage("Éponge x10", "EP-10", "https://exemple.ma/p")).toBe(renderWhatsappTemplate(DEFAULT_WHATSAPP_TEMPLATE, { product_name: "Éponge x10", reference: "EP-10", product_url: "https://exemple.ma/p" }));
  });

  it("remplace toutes les variables", () => {
    const t = "Bonjour {store_name}, je veux commander {product_name} (réf. {reference}) – {category} – {price}\n{product_url}";
    expect(renderWhatsappTemplate(t, full)).toBe(
      "Bonjour Droguerie Atlas, je veux commander Éponge x10 (réf. EP-10) – Entretien – 49,90 DH\nhttps://exemple.ma/produits/eponge",
    );
  });

  it("variables vides : lignes et parenthèses retirées, aucune balise brute", () => {
    const t = "Bonjour, je veux : {product_name} (réf. {reference})\nRéférence : {reference}\nPrix : {price}\n{product_url}";
    const msg = renderWhatsappTemplate(t, { product_name: "Seau 10 L", price: "sur demande" });
    expect(msg).toBe("Bonjour, je veux : Seau 10 L\nPrix : sur demande");
    expect(msg).not.toMatch(/[{}]/);
  });

  it("ponctuation écrite volontairement conservée sur les lignes sans variable retirée", () => {
    expect(renderWhatsappTemplate("Voici ma demande :\n{product_name}", { product_name: "Balai" })).toBe("Voici ma demande :\nBalai");
  });

  it("variable inconnue ou mal écrite : jamais affichée", () => {
    expect(renderWhatsappTemplate("Produit : {product_name} {promo}", { product_name: "Balai" })).toBe("Produit : Balai");
    expect(renderWhatsappTemplate("Code : {coupon}\nMerci", { product_name: "Balai" })).toBe("Merci");
    expect(unknownVariables("{product_name} {promo} {Reference}")).toEqual(["promo", "Reference"]);
  });
});
