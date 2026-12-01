import { describe, expect, it } from "vitest";
import { mediaUrl, productImageFileName } from "./media";

describe("nom du fichier téléchargé", () => {
  it("<slug>-<n° de photo>.webp (photo principale = 1)", () => {
    expect(productImageFileName("eponge-grattoir-double-face", 0)).toBe("eponge-grattoir-double-face-1.webp");
    expect(productImageFileName("eponge-grattoir-double-face", 2)).toBe("eponge-grattoir-double-face-3.webp");
  });
  it("slug non encore nettoyé (saisie en cours) : accents, espaces et caractères spéciaux retirés", () => {
    expect(productImageFileName("  Éponge / Grattoir x10 ", 1)).toBe("eponge-grattoir-x10-2.webp");
    expect(productImageFileName("../../etc/passwd", 0)).toBe("etc-passwd-1.webp");
  });
  it("slug vide → « photo »", () => {
    expect(productImageFileName("", 0)).toBe("photo-1.webp");
    expect(productImageFileName("---", 1)).toBe("photo-2.webp");
  });
  it("extension du fichier choisi (photo pas encore enregistrée)", () => {
    expect(productImageFileName("seau", 0, "jpg")).toBe("seau-1.jpg");
  });
  it("longueur limitée", () => {
    expect(productImageFileName("a".repeat(200), 0)).toBe(`${"a".repeat(80)}-1.webp`);
  });
  it("URL de la version la plus grande conservée", () => {
    expect(mediaUrl("products/x/abc", "orig")).toBe("/media/products/x/abc-orig.webp");
  });
});
