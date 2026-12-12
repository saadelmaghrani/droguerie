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
// pictogrammes intégrés) ; seules comptent les formes. Toute couleur devient donc noire (« none » est gardé).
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
      // Masque : seule la présence de peinture compte. url(…) (dégradés, motifs) refusé.
      if (/url\s*\(/i.test(value)) return null;
      return /^(none|transparent)$/i.test(value) ? "none" : "#000";
    }
  }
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
        result.set(name, "#000");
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
  const write = (node: Node): { ok: true; out: string } | { ok: false; error: string } => {
    let out = "";
    for (const child of node.children) {
      if (++elements > SVG_ICON_MAX_ELEMENTS) return { ok: false, error: `Pictogramme trop complexe (${SVG_ICON_MAX_ELEMENTS} éléments maximum).` };
      if (isBackgroundRect(child, box)) continue; // fond blanc / transparent : retiré (sinon carré noir)
      const attrs = cleanAttributes(child, box);
      if (!attrs.ok) return attrs;
      const inner = write(child);
      if (!inner.ok) return inner;
      if (child.name !== "g") drawn++;
      const attrText = attrs.attrs.map(([n, v]) => ` ${n}="${v}"`).join("");
      out += child.name === "g" ? `<g${attrText}>${inner.out}</g>` : `<${child.name}${attrText}/>`;
    }
    return { ok: true, out };
  };
  const body = write(root);
  if (!body.ok) return body;
  if (drawn === 0) return { ok: false, error: "Fichier refusé : aucun dessin trouvé dans ce SVG." };

  const rootAttrs = cleanAttributes({ ...root, attrs: root.attrs.filter(([n]) => !["width", "height", "x", "y", "viewbox"].includes(n)) }, box, true);
  if (!rootAttrs.ok) return rootAttrs;
  const attrs = new Map(rootAttrs.attrs);
  // Pictogramme au trait en grille 24 (lucide, feather, tabler…) : même épaisseur que les pictogrammes intégrés.
  if (viewBox === "0 0 24 24" && attrs.has("stroke") && attrs.get("stroke") !== "none" && attrs.get("fill") === "none") {
    attrs.set("stroke-width", BUILTIN_STROKE_WIDTH);
  }
  const rootText = [...attrs].map(([n, v]) => ` ${n}="${v}"`).join("");
  return { ok: true, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${rootText}>${body.out}</svg>` };
}

/** Libellé saisi : espaces normalisés, 2 à 40 caractères. */
export function cleanIconLabel(raw: unknown): { ok: true; label: string } | { ok: false; error: string } {
  const label = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (label.length < 2) return { ok: false, error: "Nom du pictogramme : 2 caractères minimum." };
  if (label.length > CUSTOM_ICON_LABEL_MAX) return { ok: false, error: `Nom du pictogramme : ${CUSTOM_ICON_LABEL_MAX} caractères maximum.` };
  return { ok: true, label };
}
