import { describe, expect, it } from "vitest";
import { cleanIconLabel, sanitizeSvgIcon, SVG_ICON_MAX_BYTES } from "./svg-icon";
import { luminance, normalizeColor, resolveLength } from "./svg-icon";

const ok = (source: string) => {
  const result = sanitizeSvgIcon(source);
  if (!result.ok) throw new Error(result.error);
  return result.svg;
};
const refused = (source: string) => {
  const result = sanitizeSvgIcon(source);
  expect(result.ok, source.slice(0, 80)).toBe(false);
  return result.ok ? "" : result.error;
};

const LUCIDE = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-bucket"><path d="M3 7h18l-2 13H5L3 7Z"/><circle cx="12" cy="4" r="1.5"/></svg>`;

describe("pictogrammes SVG ajoutés par l'admin : fichiers acceptés", () => {
  it("icône au trait (lucide, feather…) : reconstruite, même épaisseur que les pictogrammes intégrés", () => {
    expect(ok(LUCIDE)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18l-2 13H5L3 7Z"/><circle cx="12" cy="4" r="1.5"/></svg>',
    );
  });
  it("export Figma / Illustrator : prologue, commentaires, defs, clip-path, style, title retirés ; couleurs → noir", () => {
    const svg = ok(`<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Adobe Illustrator -->
<svg version="1.1" id="Calque_1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px" width="48px" height="48px" xml:space="preserve">
  <title>Seau</title>
  <defs><style>.st0{fill:#E30613;}</style><clipPath id="c"><rect width="48" height="48"/></clipPath></defs>
  <g clip-path="url(#c)" class="st0">
    <path style="fill:#E30613;stroke:none;fill-rule:evenodd" d="M4 4h40v40H4z"/>
    <polygon fill="url(#grad)" points="10,10 20,30 30,10"/>
  </g>
</svg>`);
    expect(svg).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g><path fill="#000" stroke="none" fill-rule="evenodd" d="M4 4h40v40H4z"/><polygon fill="#000" points="10,10 20,30 30,10"/></g></svg>');
  });
  it("toutes les formes de dessin, transform et opacité conservées (valeurs vérifiées)", () => {
    const svg = ok(`<svg viewBox="0 0 100 100"><g transform="translate(10 10) rotate(45)"><rect x="1" y="2" width="3" height="4" rx=".5"/><ellipse cx="5" cy="5" rx="2" ry="1" opacity="1.5"/><line x1="0" y1="0" x2="9" y2="9" stroke="red"/><polyline points="1 2 3 4" fill="none" stroke="#333"/></g></svg>`);
    expect(svg).toContain('<g transform="translate(10 10) rotate(45)">');
    expect(svg).toContain('opacity="1"'); // borné à 1
    expect(svg).toContain('<line x1="0" y1="0" x2="9" y2="9" stroke="#000"/>');
  });
  it("entités XML de base dans les valeurs ; préfixe svg:", () => {
    expect(ok(`<svg:svg xmlns:svg="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><svg:path d="M0&#32;0L10 10"/></svg:svg>`)).toContain('<path d="M0 0L10 10"/>');
  });
});

describe("pictogrammes SVG : refus stricts (sécurité)", () => {
  it.each([
    [`<svg viewBox="0 0 24 24"><script>alert(1)</script><path d="M0 0"/></svg>`, /script/],
    [`<svg viewBox="0 0 24 24" onload="alert(1)"><path d="M0 0"/></svg>`, /on…/],
    [`<svg viewBox="0 0 24 24"><path d="M0 0" onclick="alert(1)"/></svg>`, /on…/],
    [`<svg viewBox="0 0 24 24"><a href="javascript:alert(1)"><path d="M0 0"/></a></svg>`, /« a »/],
    [`<svg viewBox="0 0 24 24"><use xlink:href="#x"/></svg>`, /« use »/],
    [`<svg viewBox="0 0 24 24"><image href="https://exemple.com/x.png"/></svg>`, /« image »/],
    [`<svg viewBox="0 0 24 24"><foreignObject><div>x</div></foreignObject></svg>`, /foreignObject/],
    [`<svg viewBox="0 0 24 24"><set attributeName="onmouseover" to="alert(1)"/></svg>`, /« set »/],
    [`<svg viewBox="0 0 24 24"><animate attributeName="href" values="javascript:alert(1)"/></svg>`, /« animate »/],
    [`<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg viewBox="0 0 24 24"><path d="M0 0"/></svg>`, /DOCTYPE/],
    [`<svg viewBox="0 0 24 24"><![CDATA[<script>alert(1)</script>]]><path d="M0 0"/></svg>`, /CDATA/],
    [`<svg viewBox="0 0 24 24"><path d="M0 0" fill="&x;"/></svg>`, /entité/],
    [`<svg viewBox="0 0 24 24"><path d="M0 0" style="fill:url(https://exemple.com/x)"/></svg>`, /style/],
    [`<svg viewBox="0 0 24 24"><path d="M0 0" fill="url(https://exemple.com/x.svg#a)"/></svg>`, /valeur invalide/],
    [`<svg viewBox="0 0 24 24"><path d="M0 0;alert(1)"/></svg>`, /valeur invalide/],
    [`<svg viewBox="0 0 24 24"><path d="M0 0" transform="url(x)"/></svg>`, /valeur/],
    [`<svg viewBox="0 0 24 24"><text>Bonjour</text></svg>`, /« text »/],
    [`<svg viewBox="0 0 24 24">Bonjour<path d="M0 0"/></svg>`, /texte/],
    [`<svg viewBox="0 0 24 24"><path d="M0 0" foo="bar"/></svg>`, /« foo »/],
    [`<svg viewBox="0 0 24 24"><iframe src="x"/></svg>`, /« iframe »/],
    [`<svg viewBox="0 0 24 24"><path d="M0 0"></svg>`, /non fermée|mal imbriquées/],
    [`<svg viewBox="0 0 24 24"><path d="M0 0" fill=red/></svg>`, /mal formée/],
    [`<svg viewBox="0 0 24 24"></svg>`, /aucun dessin/],
    [`<svg><path d="M0 0"/></svg>`, /viewBox/],
    [`<svg viewBox="0 0 -5 24"><path d="M0 0"/></svg>`, /viewBox/],
    [`<html><body>x</body></html>`, /texte|non pris en charge/],
    [`PNG\u0000\u0001binaire`, /texte|SVG/],
  ])("%#", (source, message) => {
    expect(refused(source)).toMatch(message);
  });

  it("taille limitée, fichier vide refusé, éléments limités", () => {
    expect(refused("")).toMatch(/vide/);
    expect(sanitizeSvgIcon(LUCIDE, SVG_ICON_MAX_BYTES + 1)).toMatchObject({ ok: false, error: expect.stringMatching(/trop lourd/) });
    expect(refused(`<svg viewBox="0 0 24 24">${'<circle cx="1" cy="1" r="1"/>'.repeat(401)}</svg>`)).toMatch(/trop complexe/);
  });

  it("la sortie ne contient jamais de contenu dangereux, quelle que soit l'entrée acceptée", () => {
    // « javascript: » refusé même dans un attribut qui serait ignoré.
    expect(refused(`<svg viewBox="0 0 24 24" data-x="javascript:alert(1)"><path d="M1 1"/></svg>`)).toMatch(/non autorisée/);
    const svg = ok(`<svg viewBox="0 0 24 24" id="x" data-note="a" style="fill:none"><path d="M1 1" class="&quot;onload=" /></svg>`);
    expect(svg).not.toMatch(/onload|data-|class|id=|style|&/i);
    expect(svg).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M1 1"/></svg>');
  });
});

describe("nom du pictogramme", () => {
  it("2 à 40 caractères, espaces normalisés", () => {
    expect(cleanIconLabel("  Seau   et  serpillière ")).toEqual({ ok: true, label: "Seau et serpillière" });
    expect(cleanIconLabel("x").ok).toBe(false);
    expect(cleanIconLabel("x".repeat(41)).ok).toBe(false);
    expect(cleanIconLabel(null).ok).toBe(false);
  });
});

describe("longueurs avec unité ou pourcentage (SVG valides autrefois refusés : « valeur invalide pour width »)", () => {
  const svg = (inner: string, root = 'viewBox="0 0 24 24"') => `<svg xmlns="http://www.w3.org/2000/svg" ${root}>${inner}</svg>`;
  const ok = (source: string) => {
    const r = sanitizeSvgIcon(source);
    if (!r.ok) throw new Error(r.error);
    return r.svg;
  };

  it("« 24px » sur une forme : accepté (unité retirée)", () => {
    expect(ok(svg('<rect x="2px" y="2px" width="20px" height="20px" rx="2"/>'))).toContain('<rect x="2" y="2" width="20" height="20" rx="2"/>');
  });

  it("rectangle de FOND « 100% » blanc / transparent (SVGRepo, Iconify…) : retiré — sinon le pictogramme deviendrait un carré noir", () => {
    for (const fill of ["white", "#fff", "#FFFFFF", "none", "transparent", "rgb(255, 255, 255)"]) {
      const out = ok(svg(`<rect width="100%" height="100%" fill="${fill}"/><path d="M4 12h16"/>`));
      expect(out, fill).not.toContain("<rect");
      expect(out).toContain('<path d="M4 12h16"/>');
    }
    // Fond en style="" : idem.
    expect(ok(svg('<rect width="100%" height="100%" style="fill:#ffffff"/><circle cx="12" cy="12" r="5"/>'))).not.toContain("<rect");
  });

  it("forme en pourcentage (pas un fond) : convertie d'après le viewBox ; un rectangle noir plein reste un dessin", () => {
    expect(ok(svg('<rect x="25%" y="25%" width="50%" height="50%"/>'))).toContain('<rect x="6" y="6" width="12" height="12"/>');
    expect(ok(svg('<circle cx="50%" cy="50%" r="25%"/>'))).toContain('<circle cx="12" cy="12" r="6"/>');
    expect(ok(svg('<rect width="100%" height="100%" fill="#000"/>'))).toContain('<rect width="24" height="24" fill="#000"/>');
  });

  it("unités physiques converties (pt, mm, in) ; viewBox non carré : % de la largeur / de la hauteur", () => {
    expect(ok(svg('<rect x="6pt" y="0.25in" width="5mm" height="1cm"/>', 'viewBox="0 0 100 100"'))).toContain('<rect x="8" y="24" width="18.898" height="37.795"/>');
    expect(ok(svg('<rect width="50%" height="50%" fill="#000"/>', 'viewBox="0 0 40 20"'))).toContain('width="20" height="10"');
    expect(resolveLength("stroke-width", "10%", { w: 24, h: 24 })).toBeCloseTo(2.4);
  });

  it("balise <svg> : width/height « 100% » ou « 24px » avec viewBox → acceptés ; sans viewBox, « 24px » / « 0.25in » donnent les dimensions", () => {
    expect(ok(svg('<path d="M4 12h16"/>', 'width="100%" height="100%" viewBox="0 0 24 24"'))).toContain('viewBox="0 0 24 24"');
    expect(ok(svg('<path d="M4 12h16"/>', 'width="24px" height="24px"'))).toContain('viewBox="0 0 24 24"');
    expect(ok(svg('<path d="M4 12h16"/>', 'width="0.25in" height="0.25in"'))).toContain('viewBox="0 0 24 24"');
  });

  it("toujours refusés : pourcentage sans viewBox, unités inconnues, expressions", () => {
    expect(sanitizeSvgIcon(svg('<path d="M4 12h16"/>', 'width="100%" height="100%"'))).toMatchObject({ ok: false, error: expect.stringMatching(/viewBox/) });
    for (const bad of ["10vw", "calc(10px)", "10%%", "max-content", "1fr"]) {
      expect(sanitizeSvgIcon(svg(`<rect width="${bad}" height="10"/>`)), bad).toMatchObject({ ok: false, error: "Fichier refusé : valeur invalide pour « width »." });
    }
  });
});

describe("style de la balise <svg> et unités em (exports Iconfont, Flaticon, SVGRepo)", () => {
  it("<svg style=\"width: 1em; height: 1em; vertical-align: middle; fill: currentColor; overflow: hidden\"> : accepté (taille d'affichage ignorée)", () => {
    const r = sanitizeSvgIcon(`<svg class="icon" style="width: 1em;height: 1em;vertical-align: middle;fill: currentColor;overflow: hidden;" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg"><path d="M512 64L64 512h128v384h256V640h128v256h256V512h128z"/></svg>`);
    expect(r).toEqual({ ok: true, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" fill="#000"><path d="M512 64L64 512h128v384h256V640h128v256h256V512h128z"/></svg>' });
  });
  it("<svg style=\"max-width: 100%; height: auto\"> et <svg width=\"auto\"> : acceptés", () => {
    expect(sanitizeSvgIcon('<svg style="max-width:100%;height:auto" viewBox="0 0 24 24"><path d="M4 12h16"/></svg>')).toMatchObject({ ok: true });
    expect(sanitizeSvgIcon('<svg width="auto" height="auto" viewBox="0 0 24 24"><path d="M4 12h16"/></svg>')).toMatchObject({ ok: true });
  });
  it("em / rem (16 px) sur une forme ; « auto » = valeur par défaut (attribut omis) ; style non convertible ignoré", () => {
    const out = sanitizeSvgIcon('<svg viewBox="0 0 48 48"><rect x="0.5em" width="1em" height="2rem" y="auto"/><circle cx="24" cy="24" r="4" style="width:auto"/></svg>');
    expect(out).toEqual({ ok: true, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="8" width="16" height="32"/><circle cx="24" cy="24" r="4"/></svg>' });
  });
});

describe("conversion monochrome (icônes SVGRepo à fond plein : une seule couleur unie, nette, sans gris)", () => {
  const ok = (source: string) => {
    const r = sanitizeSvgIcon(source);
    if (!r.ok) throw new Error(r.error);
    return r.svg;
  };
  const fills = (svg: string) => new Set([...svg.matchAll(/(?:fill|stroke)="(#[0-9a-f]+)"/gi)].map((m) => m[1]!.toLowerCase()));
  // Type SVGRepo « cash money » : cercle de fond vert, billet arrière vert clair, billet avant blanc, médaillon vert, « $ » vert foncé.
  const CASH = `<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" xml:space="preserve"><circle style="fill:#88C057;" cx="256" cy="256" r="256"/><rect x="64" y="120" width="320" height="200" rx="14" style="fill:#E8F5E9;"/><rect x="128" y="192" width="320" height="200" rx="14" style="fill:#FFFFFF;"/><circle style="fill:#88C057;" cx="288" cy="292" r="56"/><path style="fill:#2E7D32;" d="M280 256h16v72h-16z"/></svg>`;

  it("SVGRepo « cash money » : fond retiré, billets en encre pleine séparés par un liseré, médaillon découpé, « $ » plein", () => {
    const svg = ok(CASH);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">')).toBe(true);
    expect(svg).toContain('<circle fill="#000" cx="256" cy="256" r="256"/>'); // fond : découpé (plus de disque ni de gris)
    expect(svg).toContain('<rect fill="#fff" x="64" y="120" width="320" height="200" rx="14"/>'); // billet arrière : encre
    expect(svg).toContain('<rect fill="#fff" x="128" y="192" width="320" height="200" rx="14" stroke="#000" stroke-width="12.8" stroke-linejoin="round"/>'); // billet avant : liseré
    expect(svg).toContain('<circle fill="#000" cx="288" cy="292" r="56"/>'); // médaillon couleur du fond : découpé
    expect(svg).toContain('<path fill="#fff" d="M280 256h16v72h-16z"/>'); // « $ » contrasté : encre
    expect(svg.endsWith('<rect x="0" y="0" width="512" height="512" fill="#000" mask="url(#m)"/></svg>')).toBe(true);
  });

  it("aucun niveau de gris : seulement encre (#fff) et découpe (#000) dans le masque", () => {
    for (const source of [CASH, '<svg viewBox="0 0 24 24"><rect x="2" y="2" width="12" height="12" fill="#777"/><circle cx="8" cy="8" r="3" fill="#ddd"/></svg>']) {
      expect([...fills(ok(source))].every((c) => c === "#fff" || c === "#000")).toBe(true);
    }
  });

  it("symbole BLANC sur disque sombre : disque retiré, symbole en encre pleine", () => {
    const svg = ok('<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="#333"/><path fill="#fff" d="M20 30h24v6H20z"/></svg>');
    expect(svg).toContain('<circle cx="32" cy="32" r="31" fill="#000"/>');
    expect(svg).toContain('<path fill="#fff" d="M20 30h24v6H20z"/>');
  });

  it("sans fond : formes blanches par-dessus des formes sombres → DÉCOUPE réelle", () => {
    const svg = ok('<svg viewBox="0 0 24 24"><rect x="2" y="2" width="12" height="12" fill="#111"/><circle cx="8" cy="8" r="3" fill="white"/></svg>');
    expect(svg).toContain('<rect x="2" y="2" width="12" height="12" fill="#fff"/>');
    expect(svg).toContain('<circle cx="8" cy="8" r="3" fill="#000"/>'); // trou
  });

  it("petites formes (détails) : pas de liseré qui les rongerait", () => {
    const svg = ok('<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#0a0"/><rect x="10" y="10" width="60" height="40" fill="#fff"/><rect x="20" y="20" width="5" height="5" fill="#eee"/></svg>');
    expect(svg).toContain('<rect x="20" y="20" width="5" height="5" fill="#fff"/>');
  });

  it("icône toute sombre, ou toute claire (dessinée pour fond sombre) : formes pleines, rendu inchangé", () => {
    expect(ok('<svg viewBox="0 0 24 24"><path fill="#1d4ed8" d="M2 2h20v20H2z"/></svg>')).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M2 2h20v20H2z"/></svg>');
    expect(ok('<svg viewBox="0 0 24 24"><path fill="#fff" d="M2 2h4v4H2z"/><path fill="#eee" d="M8 8h4v4H8z"/></svg>')).not.toContain("<mask");
  });

  it("sortie avec masque : seuls id=\"m\" et url(#m) générés par le site, aucun identifiant ni lien du fichier", () => {
    const svg = ok(CASH.replace("<circle", '<circle id="evil" class="x"'));
    expect(svg.match(/id="/g)).toHaveLength(1);
    expect(svg.match(/url\(/g)).toEqual(["url("]);
    expect(svg).not.toMatch(/evil|class=|style=/);
  });

  it("couleurs lues : hexa 3 / 6 / 8, rgb(), noms ; transparent → none ; currentColor / inconnu → noir", () => {
    expect(normalizeColor("#FFF")).toBe("#ffffff");
    expect(normalizeColor("#88c05780")).toBe("#88c057");
    expect(normalizeColor("#88c05700")).toBe("none");
    expect(normalizeColor("rgb(255, 0, 0)")).toBe("#ff0000");
    expect(normalizeColor("rgba(0,0,0,0)")).toBe("none");
    expect(normalizeColor("White")).toBe("#ffffff");
    expect(normalizeColor("currentColor")).toBe("#000000");
    expect(normalizeColor("hsl(10, 50%, 50%)")).toBe("#000000");
    expect(luminance("#ffffff")).toBeCloseTo(1);
    expect(luminance("#000000")).toBe(0);
  });
});

