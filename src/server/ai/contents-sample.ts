// Photo IA HYBRIDE « emballage + contenu » (lot de petits articles : agrafes, vis, forets…).
//   - l'EMBALLAGE est la vraie photo détourée (studio-cutout.ts) : jamais redessiné, textes et logo intacts ;
//   - l'IA génère SEULEMENT l'échantillon du contenu (images.generate, fond transparent), décrit par l'IA texte
//     (product-text-prompt.ts › "contents" : pièce, nombre, largeur réelle par rapport à l'emballage) ;
//   - le code pose l'échantillon devant l'emballage, à l'échelle, avec des ombres de contact, sur blanc pur.
// Utilisée par draft-service.ts pour la 1re photo IA quand l'IA texte a détecté un tel lot ; sinon photo IA classique.
import "server-only";

import sharp from "sharp";
import { openai } from "./client";
import { AiError } from "./errors";
import type { ContentsSample } from "./product-text-prompt";
import { aiImageModel } from "./scenes-openai";
import { alphaBounds, contactShadow, cutoutProduct, FILL_RATIO, MIN_STUDIO_SIDE, STUDIO_BACKGROUND, type CutoutProduct } from "./studio-cutout";

/** Consigne : l'échantillon SEUL, isolé, réaliste ; rien d'autre (ni boîte, ni texte, ni fond). */
export function contentsPrompt(sample: ContentsSample): string {
  const pieces = sample.count > 1 ? `${sample.count} of the following, lying neatly side by side and slightly fanned out` : "exactly one of the following";
  return `Photorealistic studio product photograph of ONLY ${pieces}: ${sample.itemEn}.
VIEW: seen from the front and slightly above (about 20 degrees), as if placed on a table in front of their box; entire, uncropped, centered.
NOTHING ELSE: no box, no packaging, no label, no paper, no text, no numbers, no logo, no brand, no hands, no tools, no table or floor
surface, no cast shadow, no reflection, no background of any kind.
BACKGROUND: fully transparent.
STYLE: soft even studio light from the upper left, true-to-life colours and material (metal, plastic…) reflections, sharp focus,
realistic proportions and scale. Not an illustration, drawing or 3D render.`;
}

/** Image générée → échantillon détouré (transparence fournie par le modèle, sinon détourage local), recadré au plus près. */
export async function toSampleCutout(png: Buffer): Promise<CutoutProduct> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const alpha = Buffer.alloc(info.width * info.height);
  let transparent = 0;
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = data[i * 4 + 3]!;
    if (alpha[i]! < 16) transparent++;
  }
  // Fond réellement transparent (au moins 10 % de pixels) : on garde la transparence du modèle.
  if (transparent > alpha.length * 0.1) {
    const box = alphaBounds(alpha, info.width, info.height);
    if (!box) throw new AiError("no_subject");
    const cropped = await sharp(png).ensureAlpha().extract(box).png().toBuffer();
    return { png: cropped, width: box.width, height: box.height };
  }
  // Fond opaque malgré la demande : détourage local de TOUTES les pièces (pas d'isolement d'un exemplaire unique).
  return cutoutProduct(png, { singleItem: false });
}

/** Génère l'échantillon du contenu (OpenAI, fond transparent) et le renvoie détouré. */
export async function generateContentsSample(sample: ContentsSample): Promise<{ cut: CutoutProduct; model: string; inputTokens: number; outputTokens: number }> {
  const model = aiImageModel();
  const client = await openai(); // lève not_configured si aucune clé
  const response = await client.images.generate(
    { model, prompt: contentsPrompt(sample), size: "1024x1024", quality: "medium", background: "transparent", output_format: "png" },
    { timeout: 180_000 },
  );
  const b64 = response.data?.[0]?.b64_json;
  if (!b64) throw new AiError("bad_response", "aucune image renvoyée (échantillon du contenu)");
  return {
    cut: await toSampleCutout(Buffer.from(b64, "base64")),
    model,
    inputTokens: response.usage?.input_tokens ?? 0,
    outputTokens: response.usage?.output_tokens ?? 0,
  };
}

/**
 * Disposition (pixels) : l'emballage à droite, l'échantillon devant lui à gauche, un peu plus bas (plan avant),
 * chevauchant le BAS de l'emballage (zone la moins informative ; le haut, où sont la marque et la référence, reste
 * dégagé). Échelle : largeur réelle (`widthRatio` × largeur de l'emballage) agrandie (× 1,4, au moins 50 %), comme
 * en photo produit — un échantillon à l'échelle exacte est illisible en vignette ; plafonné à 90 % de la largeur et à
 * 45 % de la hauteur de l'emballage. Le tout centré dans un carré blanc.
 */
export const SAMPLE_VISUAL_BOOST = 1.4;
export function packContentsLayout(pack: { width: number; height: number }, sample: { width: number; height: number }, widthRatio: number) {
  const ratio = Math.min(0.9, Math.max(0.5, Math.min(0.8, Math.max(0.15, widthRatio)) * SAMPLE_VISUAL_BOOST));
  const scale = Math.min((pack.width * ratio) / sample.width, (pack.height * 0.45) / sample.height);
  const sw = Math.max(1, Math.round(sample.width * scale));
  const sh = Math.max(1, Math.round(sample.height * scale));
  const front = Math.round(pack.height * 0.04); // l'échantillon est posé devant : sa base est plus basse
  const overlap = Math.round(Math.min(sw * 0.45, pack.width * 0.35));
  const groupW = sw - overlap + pack.width;
  const groupH = Math.max(pack.height, pack.height + front);
  const side = Math.max(Math.ceil(Math.max(groupW, groupH) / FILL_RATIO), MIN_STUDIO_SIDE);
  const ox = Math.round((side - groupW) / 2);
  const oy = Math.round((side - groupH) / 2);
  return {
    side,
    pack: { left: ox + sw - overlap, top: oy, width: pack.width, height: pack.height },
    sample: { left: ox, top: oy + pack.height + front - sh, width: sw, height: sh },
  };
}

/**
 * Composition finale (aucune IA) : blanc pur, ombre de l'emballage, EMBALLAGE (pixels d'origine, jamais redessiné ni
 * réduit), ombre de l'échantillon, échantillon devant. Un petit emballage est agrandi comme la photo fond blanc.
 */
export async function composePackWithContents(packInput: CutoutProduct, sample: CutoutProduct, widthRatio: number): Promise<Buffer> {
  let pack = packInput;
  const target = Math.round(MIN_STUDIO_SIDE * FILL_RATIO * 0.75);
  if (Math.max(pack.width, pack.height) < target) {
    const { data, info } = await sharp(pack.png).resize({ width: target, height: target, fit: "inside", kernel: "lanczos3" }).png().toBuffer({ resolveWithObject: true });
    pack = { png: data, width: info.width, height: info.height };
  }
  const layout = packContentsLayout(pack, sample, widthRatio);
  const sampleImg = await sharp(sample.png).resize(layout.sample.width, layout.sample.height, { fit: "fill", kernel: "lanczos3" }).png().toBuffer();
  const { side, pack: p, sample: s } = layout;
  return sharp({ create: { width: side, height: side, channels: 3, background: STUDIO_BACKGROUND } })
    .composite([
      { input: contactShadow(side, side, p.left + p.width / 2, p.top + p.height, p.width, p.height, 0.18), left: 0, top: 0 },
      { input: pack.png, left: p.left, top: p.top },
      { input: contactShadow(side, side, s.left + s.width / 2, s.top + s.height, s.width * 1.1, Math.max(s.height, p.height * 0.3), 0.28), left: 0, top: 0 },
      { input: sampleImg, left: s.left, top: s.top },
    ])
    .removeAlpha() // fond opaque : image RVB (pas de couche alpha inutile)
    .png()
    .toBuffer();
}
