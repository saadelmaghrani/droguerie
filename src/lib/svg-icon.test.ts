import { describe, expect, it } from "vitest";
import { cleanIconLabel, sanitizeSvgIcon, SVG_ICON_MAX_BYTES } from "./svg-icon";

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
    const svg = ok(`<svg viewBox="0 0 100 100"><g transform="translate(10 10) rotate(45)"><rect x="1" y="2" width="3" height="4" rx=".5"/><ellipse cx="5" cy="5" rx="2" ry="1" opacity="1.5"/><line x1="0" y1="0" x2="9" y2="9" stroke="red"/><polyline points="1 2 3 4" fill="none" stroke="#fff"/></g></svg>`);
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
