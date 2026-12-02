import { describe, expect, it } from "vitest";
import { clientAccessLink } from "./client-access";

describe("accès client (en-tête du site)", () => {
  it("lien WhatsApp du magasin, message pré-rempli, libellé accessible en français", () => {
    const link = clientAccessLink({ storeName: "Droguerie Atlas", defaultWhatsapp: "212600000000" });
    expect(link).toEqual({
      href: "https://wa.me/212600000000?text=Bonjour%20Droguerie%20Atlas%2C%20j'ai%20une%20question.",
      label: "Accès client",
      ariaLabel: "Accès client : écrire à Droguerie Atlas sur WhatsApp (nouvel onglet)",
    });
    // Compté comme un clic WhatsApp (statistiques, Pixel Meta) : même préfixe que les autres boutons.
    expect(link!.href.startsWith("https://wa.me/")).toBe(true);
  });
  it("aucun numéro WhatsApp dans les Paramètres → masqué (pas de lien mort)", () => {
    expect(clientAccessLink({ storeName: "X", defaultWhatsapp: "" })).toBeNull();
    expect(clientAccessLink({ storeName: "X", defaultWhatsapp: "  " })).toBeNull();
    expect(clientAccessLink({ storeName: "X", defaultWhatsapp: null })).toBeNull();
  });
});
