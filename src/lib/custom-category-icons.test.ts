import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATEGORY_ICON_KEYS, CATEGORY_ICONS, CategoryIcon, categoryIconKey, isCategoryIconKey, suggestCategoryIcon } from "./category-icons";

/** Attributs de la balise <svg> (sans la classe propre à chaque icône). */
function svgAttributes(icon: Parameters<typeof CategoryIcon>[0]["icon"]) {
  const html = renderToStaticMarkup(createElement(CategoryIcon, { icon, className: "size-6" }));
  const tag = /^<svg([^>]*)>/.exec(html)![1]!;
  const attrs = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  delete attrs.class;
  return { attrs, html };
}

// Clés enregistrées en base AVANT les pictogrammes maison : elles doivent toutes rester valides.
const KEYS_BEFORE = [
  "sparkles", "spray-can", "brush", "washing-machine", "trash", "paint-roller", "paintbrush", "paint-bucket", "nut", "hammer",
  "wrench", "drill", "toolbox", "ruler", "scissors", "lock", "key", "droplets", "shower-head", "bath", "zap", "plug", "cable",
  "lightbulb", "lamp", "sprout", "flower", "shovel", "waves-ladder", "paw-print", "fish", "cooking-pot", "utensils", "boxes",
  "archive", "house", "sofa", "thermometer", "air-vent", "flame", "layout-grid", "brick-wall", "smartphone", "car", "bike",
  "shirt", "gift", "package",
];

describe("pictogrammes maison des catégories", () => {
  it("« Éponges » disponible dans la grille (clé valide, libellé français)", () => {
    expect(CATEGORY_ICON_KEYS).toContain("sponge");
    expect(CATEGORY_ICONS.sponge.label).toBe("Éponges");
    expect(isCategoryIconKey("sponge")).toBe(true);
    expect(categoryIconKey("sponge", "Peinture")).toBe("sponge");
  });

  it("même style exact qu'une icône lucide : grille 24, trait currentColor 1,75, arrondi, sans remplissage", () => {
    const lucide = svgAttributes("brush");
    const custom = svgAttributes("sponge");
    for (const name of ["xmlns", "width", "height", "viewBox", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "aria-hidden"]) {
      expect(custom.attrs[name], name).toBe(lucide.attrs[name]);
    }
    expect(custom.attrs["stroke-width"]).toBe("1.75");
    expect(custom.attrs.stroke).toBe("currentColor");
    expect(custom.html).toContain('class="size-6"');
    // Aucune couleur codée en dur : la couleur vient du texte.
    expect(custom.html).not.toMatch(/fill="(?!none)|stroke="(?!currentColor)/);
  });

  it("aucune régression : anciennes clés conservées, suggestions automatiques inchangées", () => {
    for (const key of KEYS_BEFORE) expect(isCategoryIconKey(key), key).toBe(true);
    expect(new Set(CATEGORY_ICON_KEYS).size).toBe(CATEGORY_ICON_KEYS.length);
    // Une catégorie « Éponges » sans choix explicite garde sa suggestion d'avant (« Divers »).
    expect(suggestCategoryIcon("Éponges et grattoirs")).toBe("package");
    expect(suggestCategoryIcon("Entretien")).toBe("sparkles");
  });

  it("chaque pictogramme du registre s'affiche", () => {
    for (const key of CATEGORY_ICON_KEYS) expect(svgAttributes(key).html, key).toMatch(/^<svg[^>]*>.+<\/svg>$/);
  });
});
