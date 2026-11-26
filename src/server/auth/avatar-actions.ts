"use server";
// Photo de profil du compte connecté (cercle en bas du menu admin). Points d'entrée publics :
// requireAdmin() en premier ; chacun ne modifie QUE le compte connecté.

import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";
import { deleteImageFiles, processImage, readUploadedFile } from "@/server/media/images";
import { requireAdmin } from "./dal";

type Result = { ok: boolean; message: string };

export async function uploadAvatar(formData: FormData): Promise<Result> {
  const admin = await requireAdmin();
  if (!(formData instanceof FormData)) return { ok: false, message: "Requête invalide." };
  const upload = readUploadedFile(formData.get("file"));
  if (!upload.ok) return { ok: false, message: upload.error };
  const processed = await processImage(upload.file, "avatar");
  if (!processed.ok) return { ok: false, message: processed.error };

  await prisma.adminUser.update({ where: { id: admin.id }, data: { avatarKey: processed.image.key } });
  // Ancienne photo : fichiers supprimés (une clé n'est jamais réutilisée).
  if (admin.avatarKey) await deleteImageFiles(admin.avatarKey, "avatar");
  refresh();
  return { ok: true, message: "Photo de profil enregistrée." };
}

export async function removeAvatar(): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin.avatarKey) return { ok: true, message: "Aucune photo à retirer." };
  await prisma.adminUser.update({ where: { id: admin.id }, data: { avatarKey: null } });
  await deleteImageFiles(admin.avatarKey, "avatar");
  refresh();
  return { ok: true, message: "Photo retirée : vos initiales sont de nouveau affichées." };
}
