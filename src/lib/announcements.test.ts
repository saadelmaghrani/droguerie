import { describe, expect, it } from "vitest";
import { normalizeRotation, parseAnnouncementColor, parseAnnouncementLink, validateAnnouncements } from "./announcements";

describe("parseAnnouncementLink", () => {
  it("accepte vide, adresse du site et https", () => {
    expect(parseAnnouncementLink("  ")).toEqual({ ok: true, url: null });
    expect(parseAnnouncementLink("/produits?q=vis")).toEqual({ ok: true, url: "/produits?q=vis" });
    expect(parseAnnouncementLink("https://exemple.ma/promo")).toEqual({ ok: true, url: "https://exemple.ma/promo" });
  });
  it("refuse les liens dangereux ou ambigus", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "http://exemple.ma", "//evil.com", "/\\evil.com", "exemple.ma", "https://localhost", "/a b", "https://" + "a".repeat(300) + ".ma"])
      expect(parseAnnouncementLink(bad).ok, bad).toBe(false);
  });
});

describe("validateAnnouncements", () => {
  const item = (text: string, linkUrl = "") => ({ id: "x", text, linkUrl, isActive: true });
  it("nettoie les espaces et garde l'ordre", () => {
    const r = validateAnnouncements([item("  Livraison   gratuite "), item("Promo", "/produits")]);
    expect(r).toEqual({ ok: true, items: [{ id: "x", text: "Livraison gratuite", linkUrl: null, isActive: true }, { id: "x", text: "Promo", linkUrl: "/produits", isActive: true }] });
  });
  it("refuse texte vide, trop long, lien invalide, trop de messages", () => {
    expect(validateAnnouncements([item("  ")]).ok).toBe(false);
    expect(validateAnnouncements([item("a".repeat(141))]).ok).toBe(false);
    expect(validateAnnouncements([item("ok", "javascript:1")]).ok).toBe(false);
    expect(validateAnnouncements(Array.from({ length: 11 }, () => item("ok"))).ok).toBe(false);
  });
});

describe("normalizeRotation", () => {
  it("0 ou 2 à 15 secondes (entier), sinon 5", () => {
    expect(normalizeRotation("8")).toBe(8);
    expect(normalizeRotation(2)).toBe(2);
    expect(normalizeRotation(15)).toBe(15);
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(1)).toBe(5);
    expect(normalizeRotation(16)).toBe(5);
    expect(normalizeRotation(3.5)).toBe(5);
    expect(normalizeRotation(999)).toBe(5);
    expect(normalizeRotation("abc")).toBe(5);
  });
});

describe("parseAnnouncementColor", () => {
  it("vide → couleur du site (null), #RRGGBB → minuscules, le reste refusé", () => {
    expect(parseAnnouncementColor("  ")).toEqual({ ok: true, color: null });
    expect(parseAnnouncementColor(undefined)).toEqual({ ok: true, color: null });
    expect(parseAnnouncementColor("#AABBCC")).toEqual({ ok: true, color: "#aabbcc" });
    for (const bad of ["red", "#fff", "#12345g", "rgb(0,0,0)"]) expect(parseAnnouncementColor(bad).ok, bad).toBe(false);
  });
});
