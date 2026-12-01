"use server";
// Conversion HEIC → JPEG pour le navigateur (Chrome, Firefox ne savent pas lire le HEIC ; Safari convertit lui-même).
// Point d'entrée public : requireAdmin() en premier. Rien n'est enregistré : la photo convertie revient au
// navigateur, qui l'envoie ensuite comme n'importe quelle photo (aperçu, rotation, enregistrement).

import { requireAdmin } from "@/server/auth/dal";
import { convertHeicToJpeg, readUploadedFile } from "./images";

export async function convertHeicAction(formData: FormData): Promise<{ ok: true; base64: string } | { ok: false; error: string }> {
  await requireAdmin();
  if (!(formData instanceof FormData)) return { ok: false, error: "Requête invalide." };
  const upload = readUploadedFile(formData.get("file"));
  if (!upload.ok) return { ok: false, error: upload.error };
  const result = await convertHeicToJpeg(upload.file);
  return result.ok ? { ok: true, base64: result.jpeg.toString("base64") } : result;
}
