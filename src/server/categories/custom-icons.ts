// Pictogrammes de catégorie AJOUTÉS PAR L'ADMIN (grille « Pictogramme », bouton « + Ajouter »).
// Sans authentification : appelé par actions.ts, qui vérifie l'admin d'abord.
//
// Envoi : SVG uniquement, 50 Ko maximum, reconstruit par sanitizeSvgIcon (src/lib/svg-icon.ts : liste blanche,
// aucun script ni lien), puis rendu une fois par sharp pour vérifier qu'il dessine bien quelque chose.
// Fichier : UPLOAD_DIR/icons/<hex>.svg (volume Docker « uploads », sauvegardé avec les photos) ; clé en base
// « custom-<hex> », jamais en conflit avec une clé intégrée.
// Suppression : les catégories qui l'utilisaient reviennent sur « Automatique » (icon = null), dans la même
// transaction ; le fichier est supprimé ensuite.
import "server-only";

import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { CATEGORY_ICONS, customIconPath, isCustomIconKey, type CustomIconKey } from "@/lib/category-icons";
import { cleanIconLabel, sanitizeSvgIcon, SVG_ICON_MAX_BYTES } from "@/lib/svg-icon";
import { storageErrorMessage } from "@/server/media/images";
import { localStorage } from "@/server/media/storage";

/** Nombre maximum de pictogrammes ajoutés (la grille reste lisible). */
export const MAX_CUSTOM_ICONS = 60;

export type CustomIconRow = { id: string; key: CustomIconKey; label: string; usageCount: number };
export type CustomIconResult = { ok: true; icon: CustomIconRow; message: string } | { ok: false; message: string };

export async function listCustomIcons(): Promise<CustomIconRow[]> {
  const [icons, usage] = await Promise.all([
    prisma.customIcon.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, key: true, label: true } }),
    prisma.category.groupBy({ by: ["icon"], where: { icon: { startsWith: "custom-" } }, _count: { _all: true } }),
  ]);
  const counts = new Map(usage.map((u) => [u.icon, u._count._all]));
  return icons.filter((i) => isCustomIconKey(i.key)).map((i) => ({ id: i.id, key: i.key as CustomIconKey, label: i.label, usageCount: counts.get(i.key) ?? 0 }));
}

/** Le SVG nettoyé dessine-t-il quelque chose de visible ? (rendu 96 px par sharp, pixels non transparents) */
async function rendersSomething(svg: string): Promise<boolean> {
  try {
    const { data, info } = await sharp(Buffer.from(svg), { density: 300 })
      .resize(96, 96, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let visible = 0;
    for (let i = info.channels - 1; i < data.length; i += info.channels) if (data[i]! > 32) visible++;
    return visible >= 20;
  } catch {
    return false;
  }
}

export async function createCustomIcon(file: File, rawLabel: unknown): Promise<CustomIconResult> {
  const label = cleanIconLabel(rawLabel);
  if (!label.ok) return { ok: false, message: label.error };
  if (file.size === 0) return { ok: false, message: "Aucun fichier reçu." };
  if (file.size > SVG_ICON_MAX_BYTES) return { ok: false, message: `Fichier trop lourd (${Math.ceil(file.size / 1024)} Ko) : ${SVG_ICON_MAX_BYTES / 1024} Ko maximum pour un pictogramme.` };

  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    return { ok: false, message: "Ce fichier n'est pas un SVG (format texte attendu). Exportez le pictogramme en SVG." };
  }
  const clean = sanitizeSvgIcon(source, file.size);
  if (!clean.ok) return { ok: false, message: clean.error };
  if (!(await rendersSomething(clean.svg))) return { ok: false, message: "Ce SVG ne dessine rien de visible. Vérifiez le fichier exporté." };

  const sameLabel = (a: string) => a.localeCompare(label.label, "fr", { sensitivity: "base" }) === 0;
  if (Object.values(CATEGORY_ICONS).some((i) => sameLabel(i.label))) {
    return { ok: false, message: `« ${label.label} » existe déjà parmi les pictogrammes intégrés : choisissez un autre nom.` };
  }
  const existing = await prisma.customIcon.findMany({ select: { label: true } });
  if (existing.length >= MAX_CUSTOM_ICONS) return { ok: false, message: `${MAX_CUSTOM_ICONS} pictogrammes ajoutés au maximum : supprimez-en un d'abord.` };
  if (existing.some((i) => sameLabel(i.label))) return { ok: false, message: `Un pictogramme « ${label.label} » existe déjà : choisissez un autre nom.` };

  const key = `custom-${randomBytes(16).toString("hex")}` as CustomIconKey;
  const path = customIconPath(key);
  try {
    await localStorage.write(path, Buffer.from(clean.svg, "utf8"));
  } catch (error) {
    // Dossier non accessible en écriture, disque plein… : message clair au lieu d'une erreur 500.
    console.error("[pictogrammes] enregistrement impossible :", error);
    return { ok: false, message: storageErrorMessage(error) ?? "Enregistrement du pictogramme impossible. Réessayez." };
  }
  try {
    const row = await prisma.customIcon.create({ data: { key, label: label.label }, select: { id: true } });
    return { ok: true, icon: { id: row.id, key, label: label.label, usageCount: 0 }, message: `Pictogramme « ${label.label} » ajouté.` };
  } catch (error) {
    await localStorage.remove(path);
    throw error;
  }
}

/** Supprime le pictogramme ; les catégories qui l'utilisaient reviennent sur « Automatique ». */
export async function deleteCustomIcon(id: string): Promise<{ ok: true; message: string; resetCount: number } | { ok: false; message: string }> {
  const result = await prisma.$transaction(async (tx) => {
    const icon = await tx.customIcon.findUnique({ where: { id }, select: { key: true, label: true } });
    if (!icon) return null;
    const reset = await tx.category.updateMany({ where: { icon: icon.key }, data: { icon: null } });
    await tx.customIcon.delete({ where: { id } });
    return { ...icon, resetCount: reset.count };
  });
  if (!result) return { ok: false, message: "Ce pictogramme n'existe plus." };
  if (isCustomIconKey(result.key)) await localStorage.remove(customIconPath(result.key));
  const reset = result.resetCount;
  return {
    ok: true,
    resetCount: reset,
    message: `Pictogramme « ${result.label} » supprimé.${reset > 0 ? ` ${reset} catégorie${reset > 1 ? "s reviennent" : " revient"} au pictogramme automatique.` : ""}`,
  };
}

/** Pictogramme ajouté existant ? (enregistrement d'une catégorie) */
export async function customIconExists(key: string): Promise<boolean> {
  return isCustomIconKey(key) && (await prisma.customIcon.count({ where: { key } })) > 0;
}
