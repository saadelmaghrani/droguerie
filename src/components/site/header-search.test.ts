// Recherche de l'en-tête : repliée par défaut (bouton seul), champ + bouton ✕ une fois ouverte, même formulaire
// de recherche qu'avant (GET /produits, paramètre q).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HEADER_SEARCH_ID, HeaderSearch } from "./header-search";

const render = (initiallyOpen = false) => renderToStaticMarkup(createElement(HeaderSearch, { initiallyOpen }));

describe("recherche de l'en-tête", () => {
  it("par défaut : seulement le bouton 🔍, aucun champ de saisie", () => {
    const html = render();
    expect(html).toContain('aria-label="Rechercher un produit"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(`aria-controls="${HEADER_SEARCH_ID}"`);
    expect(html).not.toContain("<input");
    expect(html).toContain('data-header-search="closed"');
  });

  it("ouverte : champ « Rechercher un produit… » envoyé à /produits?q=…, bouton ✕, plus de bouton 🔍", () => {
    const html = render(true);
    expect(html).toMatch(/<form[^>]*action="\/produits"/);
    expect(html).toMatch(/<input[^>]*name="q"/);
    expect(html).toContain('placeholder="Rechercher un produit…"');
    expect(html).toContain(`id="${HEADER_SEARCH_ID}-input"`);
    expect(html).toContain('for="header-search-input"');
    expect(html).toContain('aria-label="Fermer la recherche"');
    expect(html).not.toContain('aria-expanded="false"');
  });

  it("police 16 px sur mobile (pas de zoom automatique iOS au focus), 14 px dès 768 px", () => {
    const input = render(true).match(/<input[^>]*>/)![0];
    expect(input).toMatch(/\btext-base\b/);
    expect(input).toContain("md:text-sm");
    expect(input).not.toMatch(/(?<![:\w-])text-sm\b/);
  });
});
