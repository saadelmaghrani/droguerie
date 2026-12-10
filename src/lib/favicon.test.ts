// Balises <link> du favicon : PNG du favicon enregistré (adresse propre à chaque envoi), sinon /favicon.ico.
import { describe, expect, it } from "vitest";
import { DEFAULT_FAVICON_HREF, faviconIcons } from "./favicon";

describe("icônes déclarées dans les pages", () => {
  it("favicon enregistré : PNG 32 et 512 (onglet), 180 (écran d'accueil iPhone)", () => {
    expect(faviconIcons("settings/favicon/abc")).toEqual({
      icon: [
        { url: "/media/settings/favicon/abc-32.png", sizes: "32x32", type: "image/png" },
        { url: "/media/settings/favicon/abc-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/media/settings/favicon/abc-180.png", sizes: "180x180", type: "image/png" }],
    });
  });

  it("nouvel envoi = nouvelle clé = nouvelle adresse (jamais l'ancienne icône en cache)", () => {
    const a = JSON.stringify(faviconIcons("settings/favicon/aaa"));
    const b = JSON.stringify(faviconIcons("settings/favicon/bbb"));
    expect(a).not.toBe(b);
  });

  it("aucun favicon : icône par défaut versionnée (?v=…) — nouvelle adresse si l'icône par défaut change", () => {
    expect(faviconIcons(null, "abc123")).toEqual({ icon: [{ url: "/favicon.ico?v=abc123", sizes: "any" }] });
    expect(faviconIcons(null, "abc123")).not.toEqual(faviconIcons(null, "def456"));
  });

  it("aucun favicon : icône par défaut (/favicon.ico)", () => {
    expect(faviconIcons(null)).toEqual({ icon: [{ url: DEFAULT_FAVICON_HREF, sizes: "any" }] });
    expect(DEFAULT_FAVICON_HREF).toBe("/favicon.ico");
  });
});
