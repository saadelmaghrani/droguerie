// Photos SUPPLÉMENTAIRES par OpenAI (images.edit), « Générées par l'IA ». Par défaut sur FOND BLANC PUR
// (#FFFFFF, produit centré et net) ; décor (table, studio dégradé) seulement si l'admin le choisit.
// ATTENTION : le modèle REDESSINE l'image. Pour limiter l'invention, on ne demande PAS d'autres côtés
// (l'IA devrait alors imaginer les faces cachées) : seulement la MÊME face visible (décision confirmée le
// 26/11/2026). Les 2 images d'une paire doivent pourtant être NETTEMENT différentes (pas deux quasi-doublons) :
//   - image 1 : packshot centré, produit entier ;
//   - image 2 : GROS PLAN sur la zone visible (étiquette, logo, matière), avec sa propre consigne (PAIR_RULE,
//     DETAIL_FRAMING) et son propre traitement : jamais recentrée comme l'image 1 ; si l'IA rend quand même le
//     produit entier, recadrage serré local (detailCrop) — seulement des pixels déjà présents, rien d'inventé.
// L'interface les présente comme « générées par l'IA », décochées par défaut.
import "server-only";

import { toFile } from "openai";
import sharp from "sharp";
import type { SceneBackground } from "@/lib/ai-costs";
import { openai } from "./client";
import { AiError } from "./errors";
import { composeWhite, cutoutProduct } from "./studio-cutout";

export const DEFAULT_OPENAI_IMAGE_MODEL = "gpt-image-2.5-sunburst";

export function aiImageModel(): string {
  return process.env.OPENAI_IMAGE_MODEL?.trim() || DEFAULT_OPENAI_IMAGE_MODEL;
}

const STRICT_RULES = `STRICT RULES — the product must remain exactly as in the original photo:
- Show the SAME visible side of the product as in the original. Never show a side, back or top that is not visible in the original.
- Do not change its shape, proportions, colours, materials, brand, logo, label, printed text, numbers, or packaging.
- Do not add, remove, translate, retype or "correct" any text or detail. Do not add other products, hands, people or brand names.
- If something on the product is blurry or unreadable, leave it as it is; never invent it.
- No text overlay, no watermark.`;
/** Image 1 seulement : produit entier. (L'image 2 est un gros plan : recadrée par le bord de l'image.) */
const FULL_PRODUCT = "- The whole product stays visible and uncropped.";

/**
 * UN SEUL ARTICLE (par défaut) : en magasin, le produit est souvent photographié en présentoir (plusieurs
 * exemplaires suspendus ou alignés les uns derrière les autres). La fiche vend UN article : on ne garde que
 * l'exemplaire de devant. Exception : produit vendu en lot / pack (isMultiPack, d'après le nom et les notes).
 */
export const SINGLE_ITEM_RULE = `QUANTITY: show exactly ONE single unit of the product. If the photo shows several identical units —
stacked, hanging on a display hook, overlapping, or lined up behind each other — keep only the front-most, most complete unit and
remove all the other units entirely (no partial copies, no extra handles, edges, tags or packaging of the other units behind it).
The kept unit must remain identical to the original (same packaging, label and details).`;
export const PACK_RULE = `QUANTITY: this product is sold as a set / pack: keep every item that belongs to the set, exactly as shown.`;

/** Image 2 d'une paire : différence franche avec l'image 1, sans révéler de face cachée. */
export const PAIR_RULE = `VARIATION: this is the SECOND image of a pair. The first image is a centered, eye-level packshot showing the
whole product with white margins. This image must look CLEARLY DIFFERENT from it — a much closer framing on a detail of the visible
face, with different light — never a near-duplicate and never the same full-product composition. It must not reveal any side, back or
top that is not visible in the original photo, and must not add any text, logo or detail that is not in the original.`;

/** Image 2 : cadrage serré sur la face visible (le bord de l'image coupe le produit, c'est voulu). */
const DETAIL_FRAMING = `FRAMING: tight close-up. The camera is about three times closer than for a packshot: the visible front of the
product fills the whole frame and its outer edges are cut off by the borders of the image. Centre the close-up on the most informative
visible area — label, logo, printed information, texture, material or mechanism — in razor-sharp focus.`;

/**
 * PAR DÉFAUT : fond blanc pur, comme la photo principale. Aucun décor (atelier, table, sol), aucun fond coloré
 * ou dégradé. Image 1 : packshot entier, centré, de face ; image 2 : gros plan sur un détail de la face visible.
 */
const WHITE_BACKGROUND = `BACKGROUND: pure white #FFFFFF everywhere around the product — seamless, flat and uniform.
No workshop, no table or floor surface, no horizon line, no wall, no props, no gradient, no vignette, no coloured or grey backdrop,
no reflection. Only a very soft, light contact shadow directly under the product is allowed.
FRAMING: product perfectly centered, fully visible and uncropped, filling about three quarters of the frame with even white margins
on all sides. Product in sharp focus, crisp edges, true-to-life colours.`;

export const WHITE_PROMPTS = [
  `Professional e-commerce packshot of this product, photographed straight-on at eye level, facing the camera.
Bright, even, shadowless studio lighting from the front.
${WHITE_BACKGROUND}
${STRICT_RULES}
${FULL_PRODUCT}`,
  `Professional macro detail photo of this product for an online shop, on a pure white #FFFFFF background where any background
shows. Directional soft light from the upper left that reveals the texture and relief of the material.
${DETAIL_FRAMING}
${PAIR_RULE}
${STRICT_RULES}`,
] as const;

/** Seulement si l'admin choisit « Mise en scène » : deux décors sobres pour un catalogue de droguerie. */
export const SCENE_PROMPTS = [
  `Catalogue photo of this product placed on a clean light wooden tabletop, against a softly blurred, bright neutral background
(well-lit shop or workshop ambience). Natural soft daylight, realistic shadow, product centered and in sharp focus.
${STRICT_RULES}
${FULL_PRODUCT}`,
  `Close-up lifestyle photo of this product resting on a light stone surface near a bright window, warm natural side light,
very shallow depth of field with a creamy blurred background. No other objects or products.
${DETAIL_FRAMING}
${PAIR_RULE}
${STRICT_RULES}`,
] as const;

/**
 * Photos de référence (dos, étiquette, détail) jointes APRÈS la photo principale : elles servent uniquement à lire
 * les détails exacts. L'image produite montre toujours la face visible sur la 1re photo, rien d'autre.
 */
export const REFERENCE_RULE = `REFERENCE PHOTOS: the FIRST input image is the product photo to reproduce — use its visible side and
viewpoint. The other input images are extra reference photos of the SAME product (other sides, back label, close-ups), given ONLY so
you can copy its real details exactly (brand, logo, printed text, colours, materials, shape). Never show a side that is visible only
in a reference photo, never merge several views into one, never add anything that does not appear on the product in these photos.`;

export function scenePrompt(index: 0 | 1, background: SceneBackground, singleItem = true, referenceCount = 0): string {
  return [
    (background === "scene" ? SCENE_PROMPTS : WHITE_PROMPTS)[index],
    singleItem ? SINGLE_ITEM_RULE : PACK_RULE,
    ...(referenceCount > 0 ? [REFERENCE_RULE] : []),
  ].join("\n");
}

/**
 * Garantie après génération (fond blanc) : l'IA rend souvent un « presque blanc » (#FAFAFA, voile gris).
 * L'image produite est détourée localement puis recadrée exactement comme la photo principale :
 * blanc #FFFFFF, produit centré, 12 % de marge. Si le détourage échoue : fond quasi blanc forcé à #FFFFFF.
 */
export async function enforceWhiteBackground(png: Buffer, singleItem = true): Promise<Buffer> {
  try {
    return await composeWhite(await cutoutProduct(png, { singleItem }));
  } catch {
    return whitenNearWhite(png);
  }
}

/**
 * Garantie du gros plan (image 2, fond blanc) : si le produit occupe moins de la moitié de l'image (l'IA a rendu
 * un packshot entier au lieu d'un gros plan), recadrage serré local sur le produit (zoom ≈ ×1,6), recentré sur sa
 * partie haute (étiquette, bouchon, logo le plus souvent). Seulement des pixels déjà présents : rien n'est inventé.
 * Déjà un gros plan, ou image illisible : rendue telle quelle.
 */
export async function detailCrop(png: Buffer, size = 1024): Promise<Buffer> {
  const { data, info } = await sharp(png).flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = -1, bottom = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 3;
      if (data[i]! < 235 || data[i + 1]! < 235 || data[i + 2]! < 235) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return png; // image vide (tout blanc)
  const boxW = right - left + 1;
  const boxH = bottom - top + 1;
  if (boxW * boxH >= 0.5 * info.width * info.height) return png; // déjà un gros plan
  const side = Math.max(32, Math.round(Math.max(boxW, boxH) * 0.62));
  const centerX = left + boxW / 2;
  const centerY = top + Math.min(boxH / 2, side / 2 + boxH * 0.05); // partie haute du produit
  const clamp = (v: number, max: number) => Math.max(0, Math.min(Math.round(v), max));
  const cropSide = Math.min(side, info.width, info.height);
  const cropLeft = clamp(centerX - cropSide / 2, info.width - cropSide);
  const cropTop = clamp(centerY - cropSide / 2, info.height - cropSide);
  return sharp(png)
    .flatten({ background: "#ffffff" })
    .extract({ left: cropLeft, top: cropTop, width: cropSide, height: cropSide })
    .resize(size, size, { kernel: "lanczos3" })
    .png()
    .toBuffer();
}

/** Pixels quasi blancs (les 3 canaux ≥ 240) → blanc pur ; le reste est inchangé. */
export async function whitenNearWhite(png: Buffer, threshold = 240): Promise<Buffer> {
  const { data, info } = await sharp(png).flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    if (data[i]! >= threshold && data[i + 1]! >= threshold && data[i + 2]! >= threshold) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
    }
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
}

/** Prix publics (dollars / million de jetons) : [entrée, sortie]. Indicatif. */
const IMAGE_PRICES: Record<string, [number, number]> = {
  "gpt-image-2.5-sunburst": [8, 30],
  "gpt-image-2.5-flare": [8, 30],
  "gpt-image-2.6-sunburst": [8, 30],
  "gpt-image-2.6-flare": [8, 30],
};

export function estimateImageCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const price = IMAGE_PRICES[model];
  if (!price) return 0;
  return Math.round(((inputTokens * price[0] + outputTokens * price[1]) / 1_000_000) * 10_000) / 10_000;
}

export async function sceneFromOpenAi(
  original: Buffer,
  index: 0 | 1,
  background: SceneBackground = "white",
  /** false : lot / pack (tous les articles gardés). */
  singleItem = true,
  /** Photos de référence du même produit (PNG déjà redressés, ≤ 1536 px), envoyées après la photo principale. */
  references: readonly Buffer[] = [],
): Promise<{ png: Buffer; model: string; inputTokens: number; outputTokens: number }> {
  const model = aiImageModel();
  const client = await openai(); // lève not_configured si aucune clé (admin ou .env)
  const input = await sharp(original).autoOrient().resize(1536, 1536, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const main = await toFile(input, "produit.png", { type: "image/png" });
  const refs = await Promise.all(references.map((png, i) => toFile(png, `reference-${i + 2}.png`, { type: "image/png" })));
  const response = await client.images.edit(
    {
      model,
      // Photo principale EN PREMIER (c'est elle qui est reproduite), puis les références.
      image: refs.length ? [main, ...refs] : main,
      prompt: scenePrompt(index, background, singleItem, refs.length),
      size: "1024x1024",
      quality: "medium", // ≈ 4 fois moins cher que « high », suffisant pour une vignette catalogue
      background: "opaque",
      output_format: "png",
    },
    { timeout: 180_000 }, // une génération d'image peut prendre plus d'une minute
  );
  const b64 = response.data?.[0]?.b64_json;
  if (!b64) throw new AiError("bad_response", "aucune image renvoyée");
  const generated = Buffer.from(b64, "base64");
  // Traitement PROPRE à chaque variante : l'image 1 est recentrée comme la photo principale ; l'image 2 (gros plan)
  // ne doit surtout pas l'être (le recentrage la ramènerait au même cadrage que l'image 1).
  const png =
    background !== "white" ? generated : index === 0 ? await enforceWhiteBackground(generated, singleItem) : await detailCrop(await whitenNearWhite(generated));
  return {
    png,
    model,
    inputTokens: response.usage?.input_tokens ?? 0,
    outputTokens: response.usage?.output_tokens ?? 0,
  };
}
