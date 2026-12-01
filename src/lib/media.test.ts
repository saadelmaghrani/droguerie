import { describe, expect, it } from "vitest";
import { ACCEPTED_FORMATS_LABEL, ACCEPTED_IMAGE_TYPES, checkImageFile, isHeicFile, mediaUrl, productImageFileName } from "./media";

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

describe("photos HEIC / HEIF (iPhone)", () => {
  it("reconnues par le type ou par l'extension (type vide sous Chrome / Windows)", () => {
    for (const f of [
      { name: "IMG_0001.HEIC", type: "" },
      { name: "photo.heif", type: "" },
      { name: "x", type: "image/heic" },
      { name: "x", type: "image/heif-sequence" },
    ]) expect(isHeicFile(f)).toBe(true);
    for (const f of [{ name: "photo.jpg", type: "image/jpeg" }, { name: "heic.txt", type: "text/plain" }]) expect(isHeicFile(f)).toBe(false);
  });
  it("acceptées par la zone d'envoi (type, extension et aide)", () => {
    expect(ACCEPTED_IMAGE_TYPES.split(",")).toEqual(expect.arrayContaining(["image/heic", "image/heif", ".heic", ".heif"]));
    expect(ACCEPTED_FORMATS_LABEL).toContain("HEIC");
    expect(checkImageFile({ name: "IMG_0001.HEIC", type: "", size: 2_000_000 })).toBeNull();
    expect(checkImageFile({ name: "a.heic", type: "image/heic", size: 2_000_000 })).toBeNull();
  });
  it("les autres règles restent : pas de SVG, pas de non-image, 8 Mo maximum", () => {
    expect(checkImageFile({ name: "a.svg", type: "image/svg+xml", size: 10 })).toMatch(/n'est pas une photo \(JPEG, PNG, WebP, HEIC\)/);
    expect(checkImageFile({ name: "a.pdf", type: "application/pdf", size: 10 })).toMatch(/n'est pas une photo/);
    expect(checkImageFile({ name: "a.heic", type: "", size: 9 * 1024 * 1024 })).toMatch(/trop lourd/);
  });
});
