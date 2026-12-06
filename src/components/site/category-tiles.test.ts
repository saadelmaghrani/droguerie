// Tuiles de catégories (accueil) : image de la catégorie plein cadre, sinon photo d'un produit, sinon pictogramme ;
// images légères (srcset WebP, sizes, chargement différé sauf en haut de l'accueil).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PublicCategory } from "@/server/catalogue/queries";
import { CATEGORY_TILE_SIZES, CategoryCover, CategoryTiles, INITIAL_CATEGORIES } from "./category-tiles";

const category = (id: string, cover: { coverKey: string | null; coverIsCustom: boolean }): PublicCategory => ({
  id,
  name: `Catégorie ${id}`,
  slug: `categorie-${id}`,
  description: null,
  icon: "wrench",
  productCount: 2,
  pricedCount: 0,
  ...cover,
});
const custom = category("a", { coverKey: "categories/a", coverIsCustom: true });
const product = category("b", { coverKey: "products/p/b", coverIsCustom: false });
const iconOnly = category("c", { coverKey: null, coverIsCustom: false });

const render = (categories: PublicCategory[], eager = false) => renderToStaticMarkup(createElement(CategoryTiles, { categories, eager }));
const imgs = (html: string) => [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]);

describe("tuiles de catégories", () => {
  it("image de la catégorie : plein cadre (object-cover), WebP 320/800, sizes adaptés", () => {
    const [img] = imgs(render([custom]));
    expect(img).toContain('src="/media/categories/a-800.webp"');
    expect(img).toContain('srcSet="/media/categories/a-320.webp 320w, /media/categories/a-800.webp 800w"');
    expect(img).toContain(`sizes="${CATEGORY_TILE_SIZES}"`);
    expect(img).toContain("object-cover");
    expect(img).toContain('alt=""'); // décorative : le nom est écrit sous l'image
    expect(render([custom])).toContain('data-category-cover="custom"');
  });

  it("sans image : photo principale d'un produit, entière sur fond blanc", () => {
    const html = render([product]);
    const [img] = imgs(html);
    expect(img).toContain("object-contain");
    expect(img).toContain("/media/products/p/b-320.webp 320w");
    expect(html).toContain('data-category-cover="product"');
  });

  it("ni image ni produit photographié : pictogramme (aucune image chargée)", () => {
    const html = render([iconOnly]);
    expect(imgs(html)).toHaveLength(0);
    expect(html).toContain('data-category-cover="icon"');
    expect(html).toContain("<svg");
  });

  it("cadre 4:3 identique pour toutes les tuiles (aucun décalage au chargement)", () => {
    const html = render([custom, product, iconOnly]);
    expect(html.match(/aspect-\[4\/3\]/g)).toHaveLength(3);
  });

  it("chargement : différé par défaut ; en haut de l'accueil, les 4 premières tout de suite", () => {
    const many = Array.from({ length: 6 }, (_, i) => category(`n${i}`, { coverKey: `categories/n${i}`, coverIsCustom: true }));
    expect(imgs(render(many)).every((img) => img.includes('loading="lazy"'))).toBe(true);
    const eager = imgs(render(many, true));
    expect(eager.filter((img) => img.includes('loading="eager"'))).toHaveLength(INITIAL_CATEGORIES);
    expect(eager.slice(INITIAL_CATEGORIES).every((img) => img.includes('loading="lazy"'))).toBe(true);
  });

  it("chaque tuile mène à la page de sa catégorie, avec le nombre de produits", () => {
    const html = render([custom]);
    expect(html).toContain('href="/categories/categorie-a"');
    expect(html).toContain("2 produits");
  });
});

describe("en-tête de page catégorie", () => {
  it("image de la catégorie chargée en priorité (élément principal de la page)", () => {
    const html = renderToStaticMarkup(createElement(CategoryCover, { category: custom, sizes: "100vw", eager: true }));
    expect(html).toContain('loading="eager"');
    expect(html).toContain('fetchPriority="high"');
  });
});
