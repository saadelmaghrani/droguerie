import { describe, expect, it } from "vitest";
import { parseMapsUrl } from "./external-links";
import { ADDRESS_MAX, addressLines, validateAddress } from "./store-address";

describe("adresse du magasin", () => {
  it("lignes nettoyées, vide → aucune ligne", () => {
    expect(addressLines(null)).toEqual([]);
    expect(addressLines("  \n ")).toEqual([]);
    expect(addressLines(" 12, rue   Ibn Battouta \r\n\n Quartier Maârif\n20330 Casablanca ")).toEqual(["12, rue Ibn Battouta", "Quartier Maârif", "20330 Casablanca"]);
  });
  it("validation : longueur et nombre de lignes", () => {
    expect(validateAddress("")).toBeNull();
    expect(validateAddress("12, rue X\nCasablanca")).toBeNull();
    expect(validateAddress("x".repeat(ADDRESS_MAX + 1))).toMatch(/caractères/);
    expect(validateAddress("a\nb\nc\nd\ne")).toMatch(/lignes/);
  });
});

describe("lien Google Maps", () => {
  it.each([
    ["https://maps.app.goo.gl/AbCdEf123", "https://maps.app.goo.gl/AbCdEf123"],
    ["maps.app.goo.gl/AbCdEf123", "https://maps.app.goo.gl/AbCdEf123"],
    ["http://goo.gl/maps/xyz", "https://goo.gl/maps/xyz"],
    ["https://www.google.com/maps/place/Casablanca/@33.57,-7.58,12z", "https://www.google.com/maps/place/Casablanca/@33.57,-7.58,12z"],
    ["https://www.google.co.ma/maps?q=droguerie", "https://www.google.co.ma/maps?q=droguerie"],
    ["https://maps.google.com/?q=33.57,-7.58", "https://maps.google.com/?q=33.57,-7.58"],
  ])("accepte %s", (input, value) => {
    expect(parseMapsUrl(input)).toEqual({ ok: true, value });
  });
  it.each([
    "javascript:alert(1)",
    "https://evil.com/maps",
    "https://google.com.evil.com/maps",
    "https://www.google.com/search?q=x",
    "https://goo.gl/abc",
    "https://maps.app.goo.gl/",
    "https://user:pw@maps.app.goo.gl/x",
    "ftp://maps.google.com/x",
    "",
  ])("refuse %s", (input) => {
    expect(parseMapsUrl(input).ok).toBe(false);
  });
});
