"use server";
// Bandeau d'annonce : enregistrement depuis Paramètres › Bandeau d'annonce. Point d'entrée public :
// requireAdmin() en premier. Tout est validé ici (texte, liens https/relatifs, couleurs, rotation) puis appliqué
// en UNE transaction : liste complète (ordre, actif, suppressions) + couleurs + rotation.
import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";
import { normalizeRotation, parseAnnouncementColor, validateAnnouncements, type AnnouncementInput } from "@/lib/announcements";
import { requireAdmin } from "@/server/auth/dal";
import { invalidateCatalogue } from "@/server/catalogue/cache";
import { getStoreSettings } from "@/server/settings/service";

export type AnnouncementsPayload = {
  items: AnnouncementInput[];
  /** #RRGGBB, ou "" = couleur du site. */
  bgColor: string;
  textColor: string;
  rotationSeconds: number;
};
export type AnnouncementsResult = { ok: true; message: string } | { ok: false; message: string };

export async function saveAnnouncementsAction(payload: AnnouncementsPayload): Promise<AnnouncementsResult> {
  await requireAdmin();
  if (!payload || !Array.isArray(payload.items)) return { ok: false, message: "Requête invalide." };
  const items = payload.items.map((i) => ({
    id: String(i?.id ?? ""),
    text: String(i?.text ?? "").slice(0, 1000),
    linkUrl: String(i?.linkUrl ?? "").slice(0, 1000),
    isActive: Boolean(i?.isActive),
  }));
  const valid = validateAnnouncements(items);
  if (!valid.ok) return valid;
  const bg = parseAnnouncementColor(payload.bgColor);
  if (!bg.ok) return bg;
  const fg = parseAnnouncementColor(payload.textColor);
  if (!fg.ok) return fg;

  await getStoreSettings(); // garantit l'existence de la ligne de paramètres
  await prisma.$transaction(async (tx) => {
    const existing = new Set((await tx.announcement.findMany({ select: { id: true } })).map((a) => a.id));
    const keep = valid.items.filter((i) => existing.has(i.id)).map((i) => i.id);
    await tx.announcement.deleteMany({ where: { id: { notIn: keep } } });
    for (const [position, item] of valid.items.entries()) {
      const data = { text: item.text, linkUrl: item.linkUrl, isActive: item.isActive, position };
      if (existing.has(item.id)) await tx.announcement.update({ where: { id: item.id }, data });
      else await tx.announcement.create({ data });
    }
    await tx.storeSettings.update({
      where: { id: 1 },
      data: {
        announcementBgColor: bg.color,
        announcementTextColor: fg.color,
        announcementRotationSeconds: normalizeRotation(payload.rotationSeconds),
      },
    });
  });
  invalidateCatalogue(); // le site public affiche le nouveau bandeau tout de suite
  refresh();
  return { ok: true, message: "Bandeau d'annonce enregistré." };
}
