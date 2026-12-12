// Pictogrammes AJOUTÉS PAR L'ADMIN : validation et nettoyage STRICTS d'un fichier SVG.
//
// Principe : le fichier reçu n'est JAMAIS recopié. Il est lu avec une grammaire volontairement étroite
// (balises + attributs entre guillemets, rien d'autre), puis un SVG NEUF est écrit à partir d'une liste blanche :
//  - éléments de dessin seulement (path, circle, rect, line, polyline, polygon, ellipse, g) ;
//  - attributs de géométrie et de trait seulement, valeurs vérifiées caractère par caractère ;
//  - refus net : script, foreignObject, liens (href), gestionnaires d'événements (on…), entités, DOCTYPE, CDATA,
//    url(…), texte, image, use, animations ;
//  - ignorés sans danger : title/desc/metadata/defs/style (et leur contenu), clip-path/mask/filter, id/class,
//    attributs propres aux éditeurs (Inkscape, Illustrator, Figma…).
// Couleurs : le pictogramme est affiché comme un MASQUE rempli de la couleur du texte (même rendu que les
// pictogrammes intégrés). Conversion MONOCHROME d'après la luminosité (monochromeMode) :
//  - icône toute sombre (lucide, feather…) : formes pleines, toute couleur → noir (« none » gardé) ;
//  - formes claires sur formes sombres : le clair DÉCOUPE (masque interne), les teintes donnent des nuances ;
//  - fond plein (cercle / ellipse / rectangle couvrant le dessin, ex. SVGRepo) : fond en teinte légère, dessin
//    intérieur plein d'après son contraste avec le fond — au lieu d'un disque noir.
// Trait : un pictogramme « au trait » en grille 24 (style lucide) reçoit l'épaisseur des pictogrammes intégrés.
// Logique pure (aucune dépendance), testée par svg-icon.test.ts.

export const SVG_ICON_MAX_BYTES = 50 * 1024;
export const SVG_ICON_MAX_ELEMENTS = 400;
export const CUSTOM_ICON_LABEL_MAX = 40;
/** Épaisseur de trait des pictogrammes intégrés (CategoryIcon). */
export const BUILTIN_STROKE_WIDTH = "1.75";

export type SvgIconResult = { ok: true; svg: string } | { ok: false; error: string };

const DRAWING = new Set(["path", "circle", "rect", "line", "polyline", "polygon", "ellipse", "g"]);
/** Ignorés AVEC leur contenu (aucun dessin, ou dessin réservé aux références url(#…) qu'on n'accepte pas). */
const SKIPPED_WITH_CONTENT = new Set(["title", "desc", "metadata", "defs", "style", "clippath", "mask", "lineargradient", "radialgradient", "pattern", "filter", "symbol"]);
/** Refus explicite : contenu actif, ressources externes, texte ou réutilisation d'éléments. */
const FORBIDDEN = new Set(["script", "foreignobject", "iframe", "a", "image", "use", "animate", "animatemotion", "animatetransform", "set", "text", "tspan", "textpath", "video", "audio", "object", "embed", "handler", "listener"]);

const NUMBER = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?`;
const NUMBER_RE = new RegExp(`^\\s*${NUMBER}\\s*$`);
const LENGTH_RE = new RegExp(`^\\s*${NUMBER}\\s*(?:px)?\\s*$`);
/** Longueur avec unité CSS (px, pt, pc, mm, cm, in, em, rem, ex) ou pourcentage : convertie en unités du dessin. */
const UNIT_LENGTH_RE = new RegExp(`^\\s*(${NUMBER})\\s*(px|pt|pc|mm|cm|in|em|rem|ex|%)?\\s*$`, "i");
/** em / rem : taille de police CSS par défaut (16 px) ; ex : la moitié. */
const UNIT_TO_PX: Record<string, number> = { px: 1, pt: 96 / 72, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, em: 16, rem: 16, ex: 8 };
/** Dimensions géométriques : « auto » = valeur par défaut (attribut ignoré) ; sur <svg>, seulement la taille d'affichage. */
const GEOMETRY = new Set(["x", "y", "width", "height"]);
/** Axe de référence d'un pourcentage (SVG) : largeur, hauteur, ou diagonale normalisée (r, stroke-width). */
const PERCENT_AXIS: Record<string, "w" | "h" | "d"> = {
  x: "w", width: "w", cx: "w", rx: "w", x1: "w", x2: "w",
  y: "h", height: "h", cy: "h", ry: "h", y1: "h", y2: "h",
  r: "d", "stroke-width": "d",
};
type Box = { w: number; h: number };
const NUMBER_LIST_RE = /^[-+0-9.eE,\s]*$/;
const PATH_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s+eE-]*$/;
const TRANSFORM_RE = /^(?:\s*(?:matrix|translate|scale|rotate|skewX|skewY)\s*\([-+0-9.eE,\s]*\)\s*,?)*\s*$/;
const ENUMS: Record<string, Set<string>> = {
  "stroke-linecap": new Set(["butt", "round", "square"]),
  "stroke-linejoin": new Set(["miter", "round", "bevel", "arcs", "miter-clip"]),
  "fill-rule": new Set(["nonzero", "evenodd"]),
  "clip-rule": new Set(["nonzero", "evenodd"]),
};

type Kind = "number" | "length" | "list" | "path" | "transform" | "paint" | "opacity" | "enum";
const ATTRIBUTES: Record<string, Kind> = {
  d: "path",
  cx: "length", cy: "length", r: "length", rx: "length", ry: "length",
  x: "length", y: "length", width: "length", height: "length",
  x1: "length", y1: "length", x2: "length", y2: "length",
  points: "list", transform: "transform", pathlength: "number",
  fill: "paint", stroke: "paint", "stroke-width": "length", "stroke-miterlimit": "number",
  "stroke-linecap": "enum", "stroke-linejoin": "enum", "fill-rule": "enum", "clip-rule": "enum",
  opacity: "opacity", "fill-opacity": "opacity", "stroke-opacity": "opacity",
};
/** Attributs (et propriétés de style) ignorés sans erreur. */
const IGNORED_ATTRIBUTE = /^(id|class|style|xmlns(:.*)?|version|xml:space|data-.*|(inkscape|sodipodi|sketch|serif|figma|i|x|graph|adobe):.*|clip-path|mask|filter|enable-background|overflow|color|display|visibility|vector-effect|shape-rendering|aria-.*|role|focusable|preserveaspectratio|baseprofile|stroke-dasharray|stroke-dashoffset|font-.*|letter-spacing|paint-order|color-interpolation-filters|mix-blend-mode|isolation)$/;

/**
 * Longueur → nombre en unités du dessin : « 24 », « 24px », unités physiques (pt, mm…) converties, pourcentage
 * résolu d'après le viewBox (largeur, hauteur ou diagonale selon l'attribut). null si invalide.
 */
export function resolveLength(name: string, raw: string, box: Box | null): number | null {
  const m = UNIT_LENGTH_RE.exec(raw);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = (m[2] ?? "px").toLowerCase();
  if (unit !== "%") return n * UNIT_TO_PX[unit]!;
  if (!box) return null;
  const axis = PERCENT_AXIS[name] ?? "d";
  const ref = axis === "w" ? box.w : axis === "h" ? box.h : Math.sqrt((box.w ** 2 + box.h ** 2) / 2);
  return (n / 100) * ref;
}

/** Nombre court et exact pour la sortie (pas de 0.30000000000000004). */
const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

function checkValue(name: string, kind: Kind, raw: string, box: Box | null = null): string | null {
  const value = raw.trim();
  switch (kind) {
    case "number":
      return NUMBER_RE.test(value) ? value : null;
    case "length": {
      if (LENGTH_RE.test(value)) return value.replace(/px$/, "").trim();
      const resolved = resolveLength(name, value, box);
      return resolved === null || !Number.isFinite(resolved) ? null : fmt(resolved);
    }
    case "list":
      return NUMBER_LIST_RE.test(value) ? value.replace(/\s+/g, " ") : null;
    case "path":
      return PATH_RE.test(value) ? value.replace(/\s+/g, " ") : null;
    case "transform":
      return TRANSFORM_RE.test(value) ? value.replace(/\s+/g, " ") : null;
    case "opacity": {
      if (!NUMBER_RE.test(value)) return null;
      return String(Math.min(1, Math.max(0, Number(value))));
    }
    case "enum":
      return ENUMS[name]!.has(value.toLowerCase()) ? value.toLowerCase() : null;
    case "paint": {
      // url(…) (dégradés, motifs) : traité par l'appelant. Sinon couleur normalisée « #rrggbb » ou « none ».
      if (/url\s*\(/i.test(value)) return null;
      return normalizeColor(value);
    }
  }
}

const NAMED_COLORS: Record<string, string> = {
  black: "000000", white: "ffffff", red: "ff0000", green: "008000", blue: "0000ff", yellow: "ffff00", orange: "ffa500",
  gray: "808080", grey: "808080", silver: "c0c0c0", maroon: "800000", navy: "000080", purple: "800080", teal: "008080",
  olive: "808000", lime: "00ff00", aqua: "00ffff", cyan: "00ffff", fuchsia: "ff00ff", magenta: "ff00ff", brown: "a52a2a",
  pink: "ffc0cb", gold: "ffd700", beige: "f5f5dc", ivory: "fffff0", whitesmoke: "f5f5f5", gainsboro: "dcdcdc",
  lightgray: "d3d3d3", lightgrey: "d3d3d3", darkgray: "a9a9a9", darkgrey: "a9a9a9", snow: "fffafa", ghostwhite: "f8f8ff",
};

/**
 * Peinture → « #rrggbb » ou « none ». Hexa (3, 4, 6, 8 chiffres), rgb()/rgba(), noms courants. Transparent (ou alpha
 * nul) → « none ». currentColor, nom inconnu, hsl()… → noir (encre pleine, comme avant).
 */
export function normalizeColor(raw: string): string {
  const value = raw.trim().toLowerCase();
  if (value === "none" || value === "transparent") return "none";
  let hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1];
  if (hex) {
    if (hex.length <= 4) hex = [...hex].map((c) => c + c).join("");
    if (hex.length === 8 && hex.slice(6) === "00") return "none";
    return `#${hex.slice(0, 6)}`;
  }
  const rgb = /^rgba?\(\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*(?:,\s*([\d.]+%?)\s*)?\)$/.exec(value);
  if (rgb) {
    const channel = (c: string) => Math.max(0, Math.min(255, Math.round(c.endsWith("%") ? (parseFloat(c) * 255) / 100 : parseFloat(c))));
    if (rgb[4] !== undefined && parseFloat(rgb[4]) === 0) return "none";
    return `#${[rgb[1]!, rgb[2]!, rgb[3]!].map((c) => channel(c).toString(16).padStart(2, "0")).join("")}`;
  }
  const named = NAMED_COLORS[value];
  return named ? `#${named}` : "#000000";
}

/** Luminosité perçue d'une couleur « #rrggbb » (0 = noir, 1 = blanc). */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

/** Décode les seules entités XML de base dans une valeur ; refuse toute autre entité (aucune expansion). */
function decodeBasicEntities(value: string): string | null {
  if (!value.includes("&")) return value;
  if (/&(?!(?:amp|lt|gt|quot|apos|#\d{1,5}|#x[0-9a-fA-F]{1,4});)/.test(value)) return null;
  return value.replace(/&(amp|lt|gt|quot|apos|#\d{1,5}|#x[0-9a-fA-F]{1,4});/g, (_, e: string) =>
    e === "amp" ? "&" : e === "lt" ? "<" : e === "gt" ? ">" : e === "quot" ? '"' : e === "apos" ? "'" : String.fromCharCode(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))),
  );
}

type Node = { name: string; attrs: [string, string][]; children: Node[] };

const TAG_RE = /<(\/?)([A-Za-z][\w.:-]*)((?:\s+[A-Za-z_:][\w.:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
const ATTR_RE = /([A-Za-z_:][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/g;

/** Lecture stricte : arbre de balises, ou message d'erreur. */
function parse(source: string): { ok: true; root: Node } | { ok: false; error: string } {
  let text = source.replace(/^﻿/, "");
  // Prologue XML et commentaires : retirés. Toute autre déclaration (DOCTYPE, ENTITY, CDATA, <?…?>) : refusée.
  text = text.replace(/^\s*<\?xml\s[^?]*\?>/i, "").replace(/<!--[\s\S]*?-->/g, "");
  if (/<!|<\?/.test(text)) return { ok: false, error: "Fichier refusé : déclarations XML (DOCTYPE, entités, CDATA) non autorisées." };

  const stack: Node[] = [];
  let root: Node | null = null;
  let skipDepth = 0; // > 0 : à l'intérieur d'un élément ignoré avec son contenu
  let i = 0;
  let count = 0;
  while (i < text.length) {
    const lt = text.indexOf("<", i);
    const between = text.slice(i, lt === -1 ? text.length : lt);
    if (between.trim() && skipDepth === 0) {
      return { ok: false, error: "Fichier refusé : texte non autorisé dans un pictogramme (convertissez le texte en tracés)." };
    }
    if (lt === -1) break;
    TAG_RE.lastIndex = lt;
    const m = TAG_RE.exec(text);
    if (!m) return { ok: false, error: "Fichier SVG illisible (balise mal formée)." };
    i = TAG_RE.lastIndex;
    const [, closing, rawName, rawAttrs, selfClosing] = m;
    const name = rawName!.toLowerCase().replace(/^svg:/, "");
    if (++count > SVG_ICON_MAX_ELEMENTS * 2) return { ok: false, error: `Pictogramme trop complexe (${SVG_ICON_MAX_ELEMENTS} éléments maximum).` };

    if (closing) {
      if (skipDepth > 0) {
        skipDepth--;
        continue;
      }
      const open = stack.pop();
      if (!open || open.name !== name) return { ok: false, error: "Fichier SVG illisible (balises mal imbriquées)." };
      continue;
    }
    if (FORBIDDEN.has(name)) return { ok: false, error: `Fichier refusé : élément « ${rawName} » non autorisé (contenu actif, lien ou texte).` };
    const attrs: [string, string][] = [];
    for (const a of rawAttrs!.matchAll(ATTR_RE)) {
      const attrName = a[1]!.toLowerCase();
      const value = decodeBasicEntities(a[2] ?? a[3] ?? "");
      if (value === null) return { ok: false, error: "Fichier refusé : entité XML non autorisée." };
      if (attrName.startsWith("on")) return { ok: false, error: "Fichier refusé : script (attribut « on… ») non autorisé." };
      if (/(^|:)href$/.test(attrName)) return { ok: false, error: "Fichier refusé : liens (href) non autorisés." };
      if (/javascript:|url\s*\(|expression\s*\(/i.test(value) && attrName !== "style" && !["fill", "stroke", "clip-path", "mask", "filter"].includes(attrName)) {
        return { ok: false, error: "Fichier refusé : valeur d'attribut non autorisée." };
      }
      if (attrName === "style" && /javascript:|expression\s*\(|@import|url\s*\(\s*['"]?\s*(?!#)/i.test(value)) {
        return { ok: false, error: "Fichier refusé : style non autorisé." };
      }
      attrs.push([attrName, value]);
    }
    if (skipDepth > 0 || SKIPPED_WITH_CONTENT.has(name)) {
      if (!selfClosing) skipDepth++;
      continue;
    }
    if (name !== "svg" && !DRAWING.has(name)) return { ok: false, error: `Fichier refusé : élément « ${rawName} » non pris en charge.` };
    const node: Node = { name, attrs, children: [] };
    if (name === "svg") {
      if (root) return { ok: false, error: "Fichier refusé : un seul élément <svg> attendu." };
      root = node;
    } else {
      const parent = stack[stack.length - 1];
      if (!parent) return { ok: false, error: "Fichier SVG illisible (dessin hors de <svg>)." };
      parent.children.push(node);
    }
    if (!selfClosing) stack.push(node);
  }
  if (!root) return { ok: false, error: "Ce fichier n'est pas un SVG (élément <svg> introuvable)." };
  if (stack.length > 0 || skipDepth > 0) return { ok: false, error: "Fichier SVG illisible (balise non fermée)." };
  return { ok: true, root };
}

/** Propriétés de dessin d'un attribut « style » (fill:none;stroke:#000…), converties en attributs. */
function styleDeclarations(style: string): [string, string][] {
  return style
    .split(";")
    .map((d) => d.split(":"))
    .filter((p) => p.length === 2)
    .map(([k, v]) => [k!.trim().toLowerCase(), v!.trim()] as [string, string])
    .filter(([k]) => k in ATTRIBUTES && k !== "d" && k !== "transform");
}

/**
 * `root` : balise <svg> — ses dimensions (attributs ET style : « width: 1em », « max-width: 100% ; height: auto »)
 * ne règlent que la taille d'affichage ; le SVG reconstruit prend la sienne du viewBox : ignorées.
 */
function cleanAttributes(node: Node, box: Box | null = null, root = false): { ok: true; attrs: [string, string][] } | { ok: false; error: string } {
  const style = node.attrs.find(([n]) => n === "style")?.[1];
  const fromStyle = (style ? styleDeclarations(style) : []).filter(([n]) => !(root && GEOMETRY.has(n)));
  const merged = [...fromStyle.map(([n, v]) => [n, v, true] as const), ...node.attrs.filter(([n]) => n !== "style").map(([n, v]) => [n, v, false] as const)];
  const result = new Map<string, string>();
  for (const [name, raw, inStyle] of merged) {
    // « auto » sur une dimension : valeur par défaut (SVG 2) — l'attribut est simplement omis.
    if (GEOMETRY.has(name) && raw.trim().toLowerCase() === "auto") continue;
    const kind = ATTRIBUTES[name];
    if (!kind) {
      if (IGNORED_ATTRIBUTE.test(name) || name === "viewbox") continue;
      return { ok: false, error: `Fichier refusé : attribut « ${name} » non pris en charge.` };
    }
    const value = checkValue(name, kind, raw, box);
    // Dimension en style="" non convertible : propriété d'affichage, ignorée (l'attribut de la forme fait foi).
    if (value === null && inStyle && kind === "length") continue;
    if (value === null) {
      // Peinture en url(#dégradé) : rendue comme une couleur pleine (le masque ne garde que la forme).
      if (kind === "paint" && /^url\(\s*#[\w-]+\s*\)$/i.test(raw.trim())) {
        result.set(name, "#000000");
        continue;
      }
      return { ok: false, error: `Fichier refusé : valeur invalide pour « ${name} ».` };
    }
    result.set(name, value);
  }
  return { ok: true, attrs: [...result] };
}

function viewBoxOf(root: Node): string | null {
  const raw = root.attrs.find(([n]) => n === "viewbox")?.[1];
  if (raw !== undefined) {
    const parts = raw.trim().split(/[\s,]+/);
    if (parts.length !== 4 || !parts.every((p) => NUMBER_RE.test(p))) return null;
    const [, , w, h] = parts.map(Number);
    return w! > 0 && h! > 0 ? parts.join(" ") : null;
  }
  // Sans viewBox : dimensions de la balise <svg> (« 24 », « 24px », « 0.25in »…) ; un pourcentage ne dit rien.
  const w = root.attrs.find(([n]) => n === "width")?.[1];
  const h = root.attrs.find(([n]) => n === "height")?.[1];
  const pw = w && !w.includes("%") ? resolveLength("width", w, null) : null;
  const ph = h && !h.includes("%") ? resolveLength("height", h, null) : null;
  if (pw && ph && pw > 0 && ph > 0) return `0 0 ${fmt(pw)} ${fmt(ph)}`;
  return null;
}

/** Peinture « vide » d'un fond : blanc, transparent ou aucune. */
const BLANK_PAINT = /^(none|transparent|white|#fff|#ffff|#ffffff|#ffffffff|rgba?\(\s*255\s*,\s*255\s*,\s*255\s*(,\s*[\d.]+\s*)?\))$/i;

/**
 * Rectangle de FOND (ajouté par SVGRepo, Iconify, Illustrator…) : couvre tout le dessin, rempli de blanc, de
 * transparent ou de rien, sans trait. En masque, il deviendrait un carré noir plein qui cacherait le pictogramme :
 * il est retiré.
 */
function isBackgroundRect(node: Node, box: Box): boolean {
  if (node.name !== "rect") return false;
  const style = node.attrs.find(([n]) => n === "style")?.[1];
  const attrs = new Map<string, string>([...(style ? styleDeclarations(style) : []), ...node.attrs.filter(([n]) => n !== "style")]);
  const len = (name: string, fallback: number) => (attrs.has(name) ? resolveLength(name, attrs.get(name)!, box) : fallback);
  const [x, y, w, h] = [len("x", 0), len("y", 0), len("width", 0), len("height", 0)];
  if (x === null || y === null || w === null || h === null) return false;
  const covers = x <= box.w * 0.01 && y <= box.h * 0.01 && w >= box.w * 0.98 && h >= box.h * 0.98;
  const fill = (attrs.get("fill") ?? "#000").trim();
  const stroke = (attrs.get("stroke") ?? "none").trim();
  return covers && BLANK_PAINT.test(fill) && /^(none|transparent)$/i.test(stroke);
}

/**
 * Fichier SVG reçu → SVG reconstruit (sûr), ou message d'erreur en français.
 * `bytes` : taille réelle du fichier (refus au-delà de SVG_ICON_MAX_BYTES).
 */
export function sanitizeSvgIcon(source: string, bytes = new TextEncoder().encode(source).length): SvgIconResult {
  if (bytes === 0 || !source.trim()) return { ok: false, error: "Fichier vide." };
  if (bytes > SVG_ICON_MAX_BYTES) return { ok: false, error: `Fichier trop lourd (${Math.ceil(bytes / 1024)} Ko) : ${SVG_ICON_MAX_BYTES / 1024} Ko maximum pour un pictogramme.` };
  const parsed = parse(source);
  if (!parsed.ok) return parsed;
  const { root } = parsed;
  const viewBox = viewBoxOf(root);
  if (!viewBox) return { ok: false, error: "Fichier refusé : dimensions (viewBox) absentes ou invalides." };
  const [, , boxW, boxH] = viewBox.split(" ").map(Number);
  const box: Box = { w: boxW!, h: boxH! };

  let elements = 0;
  let drawn = 0;
  const build = (node: Node): { ok: true; out: OutNode[] } | { ok: false; error: string } => {
    const out: OutNode[] = [];
    for (const child of node.children) {
      if (++elements > SVG_ICON_MAX_ELEMENTS) return { ok: false, error: `Pictogramme trop complexe (${SVG_ICON_MAX_ELEMENTS} éléments maximum).` };
      if (isBackgroundRect(child, box)) continue; // fond blanc / transparent : retiré (sinon carré noir)
      const attrs = cleanAttributes(child, box);
      if (!attrs.ok) return attrs;
      const inner = build(child);
      if (!inner.ok) return inner;
      if (child.name !== "g") drawn++;
      out.push({ name: child.name, attrs: new Map(attrs.attrs), children: inner.out });
    }
    return { ok: true, out };
  };
  const body = build(root);
  if (!body.ok) return body;
  if (drawn === 0) return { ok: false, error: "Fichier refusé : aucun dessin trouvé dans ce SVG." };

  const rootAttrs = cleanAttributes({ ...root, attrs: root.attrs.filter(([n]) => !["width", "height", "x", "y", "viewbox"].includes(n)) }, box, true);
  if (!rootAttrs.ok) return rootAttrs;
  const attrs = new Map(rootAttrs.attrs);
  // Pictogramme au trait en grille 24 (lucide, feather, tabler…) : même épaisseur que les pictogrammes intégrés.
  if (viewBox === "0 0 24 24" && attrs.has("stroke") && attrs.get("stroke") !== "none" && attrs.get("fill") === "none") {
    attrs.set("stroke-width", BUILTIN_STROKE_WIDTH);
  }

  const mode = monochromeMode(body.out, attrs, box);
  if (mode.kind === "solid") {
    // Toute peinture → noir : même rendu qu'avant pour les pictogrammes simples.
    const ink = (m: Map<string, string>) => {
      for (const k of ["fill", "stroke"]) if (m.has(k) && m.get(k) !== "none") m.set(k, "#000");
    };
    ink(attrs);
    walkNodes(body.out, (n) => ink(n.attrs));
    return { ok: true, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${attrText(attrs)}>${serialize(body.out)}</svg>` };
  }

  // Masque interne STRICTEMENT BINAIRE (blanc = encre pleine, noir = découpe ; aucun gris), appliqué à un rectangle
  // noir : en image comme en masque CSS, le dessin est d'une seule couleur unie (celle du site), net, avec ses
  // découpes. Fond plein : retiré (découpé) ; formes proches du fond : découpées ; formes contrastées : encre.
  const isInk = (paint: string, isBackground: boolean): boolean => {
    const l = luminance(paint);
    if (mode.kind === "background") return !isBackground && Math.abs(l - mode.backgroundLuminance) >= INK_CONTRAST;
    return l < 0.6;
  };
  const level = (paint: string, isBackground: boolean): string => (paint === "none" ? "none" : isInk(paint, isBackground) ? INK : CUT);
  const toLevels = (m: Map<string, string>, isBackground: boolean) => {
    for (const k of ["fill", "stroke"]) if (m.has(k)) m.set(k, level(m.get(k)!, isBackground));
  };
  // Remplissage par défaut (noir) rendu explicite, sur le groupe qui reprend les attributs de la balise <svg>.
  if (!attrs.has("fill")) attrs.set("fill", "#000000");
  const rootFill = attrs.get("fill")!;
  toLevels(attrs, false);
  // Couleur effective (héritage des groupes) avant conversion : sert à repérer les formes d'encre superposées.
  let inkShapes = 0;
  const gap = fmt(Math.min(boxW!, boxH!) * SEPARATION_GAP);
  const convert = (nodes: readonly OutNode[], inheritedFill: string) => {
    for (const n of nodes) {
      const isBackground = mode.kind === "background" && n === mode.node;
      // Le fond porte sa propre couleur (pas celle héritée du groupe).
      if (isBackground && !n.attrs.has("fill")) n.attrs.set("fill", mode.backgroundFill);
      const fill = n.attrs.get("fill") ?? inheritedFill;
      if (n.name === "g") {
        toLevels(n.attrs, false);
        convert(n.children, fill);
        continue;
      }
      const ink = fill !== "none" && isInk(fill, isBackground);
      toLevels(n.attrs, isBackground);
      // Grande forme d'encre posée sur une autre (2e billet sur le 1er…) : liseré découpé autour, sinon les deux
      // se fondraient en une seule tache unie et le détail serait perdu.
      if (ink && !n.attrs.has("stroke") && inkShapes++ > 0 && isLargeShape(n, box)) {
        n.attrs.set("stroke", CUT);
        n.attrs.set("stroke-width", gap);
        n.attrs.set("stroke-linejoin", "round");
      }
    }
  };
  convert(body.out, rootFill);
  const [minX, minY] = viewBox.split(" ");
  const area = `x="${minX}" y="${minY}" width="${boxW}" height="${boxH}"`;
  return {
    ok: true,
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">` +
      `<mask id="m" maskUnits="userSpaceOnUse" ${area}><g${attrText(attrs)}>${serialize(body.out)}</g></mask>` +
      `<rect ${area} fill="#000" mask="url(#m)"/></svg>`,
  };
}

/** Élément reconstruit (attributs déjà vérifiés). */
type OutNode = { name: string; attrs: Map<string, string>; children: OutNode[] };

const attrText = (m: Map<string, string>) => [...m].map(([n, v]) => ` ${n}="${v}"`).join("");
const serialize = (nodes: readonly OutNode[]): string =>
  nodes.map((n) => (n.name === "g" ? `<g${attrText(n.attrs)}>${serialize(n.children)}</g>` : `<${n.name}${attrText(n.attrs)}/>`)).join("");
function walkNodes(nodes: readonly OutNode[], visit: (n: OutNode) => void): void {
  for (const n of nodes) {
    visit(n);
    walkNodes(n.children, visit);
  }
}

/** Niveaux du masque interne : encre pleine ou découpe, rien entre les deux (rendu monochrome net). */
const INK = "#fff";
const CUT = "#000";
/** Écart de luminosité avec le fond au-delà duquel une forme est de l'encre (sinon : découpée, comme le fond). */
export const INK_CONTRAST = 0.15;
/** Liseré de séparation entre grandes formes d'encre superposées : 2,5 % du côté du dessin. */
export const SEPARATION_GAP = 0.025;

/** Grande forme simple (≥ 30 % du dessin sur ses deux côtés) : candidate au liseré de séparation. */
function isLargeShape(n: OutNode, box: Box): boolean {
  const num = (k: string) => Number(n.attrs.get(k) ?? 0) || 0;
  const minW = box.w * 0.3;
  const minH = box.h * 0.3;
  if (n.name === "rect") return num("width") >= minW && num("height") >= minH;
  if (n.name === "circle") return num("r") * 2 >= Math.min(minW, minH);
  if (n.name === "ellipse") return num("rx") * 2 >= minW && num("ry") * 2 >= minH;
  if (n.name === "polygon") {
    const v = (n.attrs.get("points") ?? "").split(/[\s,]+/).filter(Boolean).map(Number);
    const xs = v.filter((_, i) => i % 2 === 0);
    const ys = v.filter((_, i) => i % 2 === 1);
    return xs.length > 2 && Math.max(...xs) - Math.min(...xs) >= minW && Math.max(...ys) - Math.min(...ys) >= minH;
  }
  return false;
}

type MonochromeMode =
  | { kind: "solid" }
  | { kind: "knockout" }
  | { kind: "background"; node: OutNode; backgroundFill: string; backgroundLuminance: number };

/**
 * Choix de la conversion monochrome, d'après les couleurs EFFECTIVES (héritage des groupes compris) :
 *  - « background » : la 1re forme dessinée est un fond plein (cercle / ellipse / rectangle couvrant ≥ 90 % du dessin,
 *    peinture non vide) suivi d'autres formes ;
 *  - « knockout » : formes claires (luminosité ≥ 0,6) ET sombres mêlées ;
 *  - « solid » : sinon (toutes sombres, ou toutes claires : icône dessinée pour fond sombre → encre pleine).
 */
function monochromeMode(nodes: readonly OutNode[], rootAttrs: Map<string, string>, box: Box): MonochromeMode {
  const leaves: { node: OutNode; fill: string; stroke: string }[] = [];
  const visit = (list: readonly OutNode[], fill: string, stroke: string) => {
    for (const n of list) {
      const f = n.attrs.get("fill") ?? fill;
      const s = n.attrs.get("stroke") ?? stroke;
      if (n.name === "g") visit(n.children, f, s);
      else leaves.push({ node: n, fill: f, stroke: s });
    }
  };
  visit(nodes, rootAttrs.get("fill") ?? "#000000", rootAttrs.get("stroke") ?? "none");
  const first = leaves[0];
  if (first && leaves.length > 1 && first.fill !== "none" && coversBox(first.node, box)) {
    return { kind: "background", node: first.node, backgroundFill: first.fill, backgroundLuminance: luminance(first.fill) };
  }
  const paints = leaves.flatMap((l) => [l.fill, l.stroke]).filter((p) => p !== "none");
  const light = paints.some((p) => luminance(p) >= 0.6);
  const dark = paints.some((p) => luminance(p) < 0.6);
  return light && dark ? { kind: "knockout" } : { kind: "solid" };
}

/** Forme simple (cercle, ellipse, rectangle) couvrant le dessin : un FOND. */
function coversBox(n: OutNode, box: Box): boolean {
  const num = (k: string, d = 0) => {
    const v = Number(n.attrs.get(k) ?? d);
    return Number.isFinite(v) ? v : d;
  };
  if (n.attrs.has("transform")) return false;
  const min = Math.min(box.w, box.h);
  if (n.name === "circle") return num("r") >= min * 0.45;
  if (n.name === "ellipse") return num("rx") >= box.w * 0.45 && num("ry") >= box.h * 0.45;
  if (n.name === "rect") return num("width") >= box.w * 0.9 && num("height") >= box.h * 0.9;
  return false;
}

/** Libellé saisi : espaces normalisés, 2 à 40 caractères. */
export function cleanIconLabel(raw: unknown): { ok: true; label: string } | { ok: false; error: string } {
  const label = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (label.length < 2) return { ok: false, error: "Nom du pictogramme : 2 caractères minimum." };
  if (label.length > CUSTOM_ICON_LABEL_MAX) return { ok: false, error: `Nom du pictogramme : ${CUSTOM_ICON_LABEL_MAX} caractères maximum.` };
  return { ok: true, label };
}
