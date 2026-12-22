// Ligne « Bandeau d'annonce » des Paramètres : résumé (nombre de messages actifs) et, dans sa fenêtre,
// l'éditeur des messages (announcements-editor.tsx). Composant serveur : lit les messages (actifs ou non).
import { Megaphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/prisma";
import { normalizeRotation } from "@/lib/announcements";
import { DEFAULT_PRIMARY_COLOR, readableTextColor } from "@/lib/color";
import { AnnouncementsEditor } from "./announcements-editor";
import { SettingsRow } from "./settings-row";

export async function AnnouncementsRow() {
  const [settings, rows] = await Promise.all([
    prisma.storeSettings.findUnique({ where: { id: 1 }, select: { primaryColor: true, announcementBgColor: true, announcementTextColor: true, announcementRotationSeconds: true } }),
    prisma.announcement.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, text: true, linkUrl: true, isActive: true } }),
  ]);
  const theme = settings?.primaryColor ?? DEFAULT_PRIMARY_COLOR;
  const active = rows.filter((r) => r.isActive).length;
  return (
    <SettingsRow
      id="annonces"
      title="Bandeau d'annonce"
      description="Messages défilants tout en haut du site (promotion, livraison, horaires…)."
      summary={rows.length === 0 ? "Aucun message" : `${active} message${active > 1 ? "s" : ""} affiché${active > 1 ? "s" : ""} sur ${rows.length}`}
      icon={<Megaphone aria-hidden />}
      actionLabel="Gérer le bandeau"
      wide
      badge={active === 0 ? <Badge variant="outline">Masqué</Badge> : null}
    >
      <AnnouncementsEditor
        initialItems={rows.map((r) => ({ id: r.id, text: r.text, linkUrl: r.linkUrl ?? "", isActive: r.isActive }))}
        initialBgColor={settings?.announcementBgColor ?? ""}
        initialTextColor={settings?.announcementTextColor ?? ""}
        themeBgColor={theme}
        themeTextColor={readableTextColor(theme)}
        initialRotation={normalizeRotation(settings?.announcementRotationSeconds)}
      />
    </SettingsRow>
  );
}
