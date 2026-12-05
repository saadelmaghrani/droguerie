// Logo envoyé au format SVG : contrôle de sécurité AVANT conversion en image (WebP).
//
// Le SVG n'est jamais servi tel quel : il est rendu en image par sharp (librsvg), qui n'exécute aucun script.
// Ce contrôle refuse en plus tout ce qui pourrait faire lire au serveur une ressource extérieure (fichier local,
// adresse réseau) pendant le rendu : entités / DOCTYPE (XXE), liens href externes, url(…) externes, @import,
// feuilles de style XML. Les couleurs, dégradés et textes du logo sont conservés.
// Logique pure, testée par svg-logo.test.ts.

/** Ressources internes autorisées : ancre (#id) ou image intégrée (data:image/png|jpeg|webp|gif). */
const LOCAL_REF = /^\s*(?:#|data:image\/(?:png|jpe?g|webp|gif)[;,])/i;

export function isSvgText(text: string): boolean {
  return /<svg[\s>]/i.test(text.slice(0, 4096));
}

export function checkSvgLogo(text: string): { ok: true } | { ok: false; error: string } {
  const invalid = { ok: false as const, error: "Ce SVG contient des éléments non autorisés (script, lien ou ressource externe). Exportez-le à nouveau ou envoyez un PNG." };
  if (!isSvgText(text)) return { ok: false, error: "Ce fichier n'est pas un SVG lisible." };
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet|<script|<foreignObject|@import/i.test(text)) return invalid;
  if (/\son[a-z]+\s*=/i.test(text)) return invalid;
  for (const match of text.matchAll(/\b(?:xlink:)?href\s*=\s*(["'])([^"']*?)\1/gi)) {
    if (!LOCAL_REF.test(match[2]!)) return invalid;
  }
  for (const match of text.matchAll(/url\(\s*(["']?)([^)]*?)\1\s*\)/gi)) {
    if (!LOCAL_REF.test(match[2]!)) return invalid;
  }
  return { ok: true };
}
