import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HeroBackground } from "@/components/site/hero-background";
import { appendHeroDraft, heroDraftDirty, heroItemsFromKeys, heroSlides, moveHeroItem, parseHeroPlan, type HeroDraftItem } from "./hero-images";

const file = (name: string) => new File([new Uint8Array([1])], name, { type: "image/jpeg" });
const saved = ["settings/hero/a", "settings/hero/b"];

describe("brouillon des images de la bannière", () => {
  it("modifié seulement si la liste finale diffère (ajout, retrait, ordre)", () => {
    const items = heroItemsFromKeys(saved);
    expect(heroDraftDirty(items, saved)).toBe(false);
    expect(heroDraftDirty(moveHeroItem(items, 0, 1), saved)).toBe(true);
    expect(heroDraftDirty(items.slice(1), saved)).toBe(true);
    expect(heroDraftDirty([...items, { id: "n", kind: "new", file: file("c.jpg"), previewUrl: "blob:c" }], saved)).toBe(true);
  });
  it("déplacement : échange avec la voisine, sans sortir des limites", () => {
    expect(moveHeroItem(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveHeroItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveHeroItem(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
  it("aller-retour navigateur → serveur : ordre conservé, fichiers associés", () => {
    const items: HeroDraftItem[] = [
      { id: "n1", kind: "new", file: file("neuve.jpg"), previewUrl: "blob:1" },
      ...heroItemsFromKeys(["settings/hero/b"]),
      { id: "n2", kind: "new", file: file("autre.jpg"), previewUrl: "blob:2" },
    ];
    const data = new FormData();
    appendHeroDraft(data, items);
    const parsed = parseHeroPlan(data, saved);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.plan!.map((p) => ("saved" in p ? p.saved : (p.file as File).name))).toEqual(["neuve.jpg", "settings/hero/b", "autre.jpg"]);
  });
  it("champ absent : bannière inchangée ; liste vide : toutes les images retirées", () => {
    expect(parseHeroPlan(new FormData(), saved)).toEqual({ ok: true, plan: null });
    const data = new FormData();
    appendHeroDraft(data, []);
    expect(parseHeroPlan(data, saved)).toEqual({ ok: true, plan: [] });
  });
  it("au-delà de 3 images : refus clair", () => {
    const data = new FormData();
    data.set("heroImages", JSON.stringify([{ saved: "settings/hero/a" }, { saved: "settings/hero/b" }, { file: "heroFile0" }, { file: "heroFile1" }]));
    expect(parseHeroPlan(data, saved)).toEqual({ ok: false, error: "Bannière : 3 images au maximum." });
  });
  it("clé inconnue (fichier quelconque du serveur), doublon ou format falsifié : refus", () => {
    const with_ = (list: unknown) => {
      const data = new FormData();
      data.set("heroImages", JSON.stringify(list));
      return parseHeroPlan(data, saved);
    };
    expect(with_([{ saved: "products/x/../../.env" }])).toMatchObject({ ok: false });
    expect(with_([{ saved: "settings/hero/a" }, { saved: "settings/hero/a" }])).toMatchObject({ ok: false });
    expect(with_([{ file: "logoFile" }])).toMatchObject({ ok: false });
    expect(with_({ saved: "settings/hero/a" })).toMatchObject({ ok: false });
  });
});

describe("rendu de la bannière", () => {
  const render = (keys: string[]) => renderToStaticMarkup(createElement(HeroBackground, { imageKeys: keys }));
  const imgs = (html: string) => [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]);

  it("aucune image : couleur du magasin, pas de voile", () => {
    const html = render([]);
    expect(imgs(html)).toHaveLength(0);
    expect(html).toContain("bg-[var(--brand)]");
    expect(html).not.toContain("data-hero-scrim");
  });
  it("une image : fixe, prioritaire, sans animation ; voile de lisibilité présent", () => {
    const [img, ...rest] = imgs(render(["settings/hero/a"]));
    expect(rest).toHaveLength(0);
    expect(img).toContain('src="/media/settings/hero/a-1600.webp"');
    expect(img).toMatch(/fetchPriority="high"|fetchpriority="high"/);
    expect(img).not.toContain("animation");
    expect(render(["settings/hero/a"])).toContain("data-hero-scrim");
  });
  it("trois images : 1re fixe, les suivantes en fondu décalé (6 s chacune, cycle 18 s), chargement basse priorité", () => {
    const [first, second, third] = imgs(render(["settings/hero/a", "settings/hero/b", "settings/hero/c"]));
    expect(first).not.toContain("animation");
    expect(second).toContain("animation:hero-slide-3-mid 18s linear 6s infinite both");
    expect(third).toContain("animation:hero-slide-3-last 18s linear 12s infinite both");
    for (const img of [second, third]) expect(img).toMatch(/fetchPriority="low"|fetchpriority="low"/);
    expect(second).toContain('data-hero-slide="1"');
  });
  it("plus de 3 clés reçues : 3 affichées au plus", () => {
    expect(heroSlides(["a", "b", "c", "d"])).toHaveLength(3);
  });
  it("« réduire les animations » : les images 2 et 3 ne sont pas téléchargées (pixel vide à la place)", () => {
    const html = render(["settings/hero/a", "settings/hero/b", "settings/hero/c"]);
    expect(html.match(/<source media="\(prefers-reduced-motion: reduce\)" srcSet="data:image\/gif;base64,/g)).toHaveLength(2);
    expect(html.indexOf("<picture>")).toBeGreaterThan(html.indexOf("settings/hero/a-1600")); // la 1re reste une image simple
  });

  it("chaque animation utilisée existe dans globals.css, et « réduire les animations » la coupe", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const names = [2, 3].flatMap((n) => heroSlides(Array.from({ length: n }, (_, i) => `k${i}`)).flatMap((s) => (s.animation ? [s.animation.split(" ")[0]] : [])));
    expect(names).toEqual(["hero-slide-2-last", "hero-slide-3-mid", "hero-slide-3-last"]);
    for (const name of names) expect(css).toContain(`@keyframes ${name} `);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*{\s*\[data-hero-slide\]\s*{\s*animation: none !important;/);
  });
});
