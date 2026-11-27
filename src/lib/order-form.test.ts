import { describe, expect, it } from "vitest";
import { validateOrder, validateOrderUpdate } from "./order-form";

const valid = { customerName: "  Karim  Alaoui ", city: "Casablanca", address: "12 rue des Lilas,\n   Maârif", phone: "06 12 34 56 78" };

describe("formulaire de commande", () => {
  it("accepte une demande complète et normalise le téléphone (format international)", () => {
    const result = validateOrder(valid);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.customerName).toBe("Karim Alaoui");
      expect(result.data.phone).toBe("212612345678");
      expect(result.data.address).toBe("12 rue des Lilas,\n Maârif");
    }
  });

  it("tous les champs sont obligatoires", () => {
    const result = validateOrder({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.fieldErrors).sort()).toEqual(["address", "city", "customerName", "phone"]);
  });

  it("refuse un téléphone invalide et les textes trop longs", () => {
    const result = validateOrder({ ...valid, phone: "abc", city: "x".repeat(61) });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.phone).toBeTruthy();
      expect(result.fieldErrors.city).toMatch(/60 caractères maximum/);
    }
  });
});

describe("modification d'une commande (admin)", () => {
  it("valide coordonnées + statut + note, téléphone normalisé, note vide → null", () => {
    const result = validateOrderUpdate({ ...valid, status: "CONFIRMED", adminNote: "   " });
    expect(result).toEqual({ ok: true, data: { customerName: "Karim Alaoui", city: "Casablanca", address: "12 rue des Lilas,\n Maârif", phone: "212612345678", status: "CONFIRMED", adminNote: null } });
  });

  it("retours à la ligne CRLF (envoi de formulaire) enregistrés en \\n", () => {
    const result = validateOrderUpdate({ ...valid, address: "10 bd Test\r\n2e étage", status: "NEW", adminNote: "a\r\nb" });
    expect(result.ok && result.data.address).toBe("10 bd Test\n2e étage");
    expect(result.ok && result.data.adminNote).toBe("a\nb");
    expect(validateOrder({ ...valid, address: "1 rue\r\nBloc B" }).ok && (validateOrder({ ...valid, address: "1 rue\r\nBloc B" }) as { data: { address: string } }).data.address).toBe("1 rue\nBloc B");
  });

  it("refuse un statut inconnu, un téléphone invalide, une note trop longue et les champs vides", () => {
    const result = validateOrderUpdate({ ...valid, customerName: "", phone: "12", status: "PAID", adminNote: "x".repeat(501) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.fieldErrors).sort()).toEqual(["adminNote", "customerName", "phone", "status"]);
  });
});
