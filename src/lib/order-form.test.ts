import { describe, expect, it } from "vitest";
import { validateOrder } from "./order-form";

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
