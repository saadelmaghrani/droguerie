// Montages « produit d'origine » à partir d'une photo du produit (section Photos de l'admin) :
// détourage local UNE fois (ISNet, gratuit, sur le serveur) → produit posé, pixels d'origine à l'échelle 1:1,
// sur un décor dessiné par le code (studio / table, voir studio-cutout.ts). Aucune IA générative, aucun appel payant.
// Rien n'est écrit sur le disque : les images sont renvoyées au navigateur et rejoignent les photos du formulaire
// (enregistrées avec le produit, rotation en attente comprise). Sans authentification : appelé par image-actions.ts.
import "server-only";

import sharp from "sharp";
import { isMultiPack } from "@/lib/multi-pack";
import { sharpAngle, type QuarterTurn } from "@/lib/image-rotation";
import { MONTAGE_LABELS, type MontageStyle } from "@/lib/montages";
import { AiError } from "@/server/ai/errors";
import { composeMontage, cutoutProduct } from "@/server/ai/studio-cutout";

/** Côté maximum renvoyé (= la plus grande version conservée d'une photo produit). */
export const MONTAGE_MAX_SIDE = 2400;

export type Montage = { style: MontageStyle; label: string; webp: Buffer };
export type MontageResult = { ok: true; montages: Montage[] } | { ok: false; message: string };

const SOURCE_FORMATS = new Set(["jpeg", "png", "webp", "gif", "tiff", "heif"]);

const MESSAGES: Partial<Record<string, string>> = {
  cutout_unavailable: "Montage impossible : le détourage n'est pas installé sur le serveur (npm run ai:model).",
  no_subject: "Aucun produit net détecté sur cette photo. Choisissez une photo où le produit est bien visible et centré.",
};

/**
 * @param source photo lisible par sharp (orientation EXIF respectée) ;
 * @param rotation quart de tour EN ATTENTE sur cette photo : le montage part de la photo telle qu'affichée ;
 * @param productName nom saisi : un seul exemplaire gardé s'il ne s'agit pas d'un lot / pack.
 */
export async function createMontages(source: Buffer, styles: readonly MontageStyle[], rotation: QuarterTurn, productName: string): Promise<MontageResult> {
  if (styles.length === 0) return { ok: false, message: "Choisissez au moins un décor." };
  try {
    // Vrai format vérifié (SVG refusé), protection contre les images démesurées.
    const { format, width = 0, height = 0 } = await sharp(source, { limitInputPixels: false }).metadata();
    if (!format || !SOURCE_FORMATS.has(format)) return { ok: false, message: "Format non accepté. Utilisez une photo JPEG, PNG ou WebP." };
    if (width * height > 50_000_000) return { ok: false, message: "Image trop grande (plus de 50 millions de pixels)." };
    const input = rotation ? await sharp(source).autoOrient().rotate(sharpAngle(rotation)).png({ compressionLevel: 1 }).toBuffer() : source;
    const cut = await cutoutProduct(input, { singleItem: !isMultiPack(productName) });
    const montages: Montage[] = [];
    for (const style of styles) {
      const png = await composeMontage(cut, style);
      // Qualité élevée : le fichier repasse par le traitement habituel (WebP 320 / 800 / 1600 / 2400) à l'enregistrement.
      const webp = await sharp(png)
        .resize({ width: MONTAGE_MAX_SIDE, height: MONTAGE_MAX_SIDE, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 95, effort: 4 })
        .toBuffer();
      montages.push({ style, label: MONTAGE_LABELS[style], webp });
    }
    return { ok: true, montages };
  } catch (error) {
    if (error instanceof AiError && MESSAGES[error.kind]) return { ok: false, message: MESSAGES[error.kind]! };
    console.error("[montage] création impossible :", error);
    return { ok: false, message: "Montage impossible avec cette photo. Essayez une autre photo." };
  }
}
