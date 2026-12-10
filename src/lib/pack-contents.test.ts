import { describe, expect, it } from "vitest";
import { smallItemsPack } from "./pack-contents";

describe("petits articles vendus en boîte (d'après le nom)", () => {
  it("reconnus : agrafes, vis, clous, chevilles, forets, piles… (accents, majuscules, pluriel)", () => {
    expect(smallItemsPack("Agrafes Uni Guard 131/6 mm (5 000 pièces)")).toBe("agrafe");
    expect(smallItemsPack("Boîte de VIS à bois 4x40")).toBe("vis");
    expect(smallItemsPack("Clous tête plate 50 mm")).toBe("clou");
    expect(smallItemsPack("Chevilles nylon Ø6 (100)")).toBe("cheville");
    expect(smallItemsPack("Coffret de mèches béton")).toBe("meche");
    expect(smallItemsPack("Piles alcalines AA x4")).toBe("pile");
    expect(smallItemsPack("Serre-câbles noirs 200 mm")).toBe("serre-cable");
  });
  it("les notes comptent aussi", () => {
    expect(smallItemsPack("Uni Guard 131/6", "boîte d'agrafes pour agrafeuse murale")).toBe("agrafe");
  });
  it("pas de faux positif : outils, appareils, contenants, mots voisins", () => {
    for (const name of ["Visseuse sans fil 18 V", "Lampe frontale LED", "Pointeau automatique", "Pot de peinture blanche 2,5 L", "Agrafeuse murale", "Pistolet à silicone", "Éponge grattoir"]) {
      expect(smallItemsPack(name), name).toBeNull();
    }
  });
});
