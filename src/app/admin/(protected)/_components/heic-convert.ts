// Photo HEIC / HEIF (iPhone) → JPEG dans le navigateur, AVANT tout le reste (aperçu, rotation, envoi) :
//   1. le navigateur la décode lui-même (Safari sur Mac / iPhone) : canvas → JPEG (orientation de l'appareil
//      appliquée, aucune métadonnée copiée : ni EXIF ni GPS) ;
//   2. sinon (Chrome, Firefox) : conversion par le serveur (convertHeicAction), avec un message explicite si le
//      serveur n'a pas le codec HEIC.
import { HEIC_CONVERT_MAX_SIDE } from "@/lib/media";
import { convertHeicAction } from "@/server/media/heic-actions";

const jpegName = (name: string) => `${name.replace(/\.(heic|heif)$/i, "") || "photo"}.jpg`;

async function decodeInBrowser(file: File): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, HEIC_CONVERT_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    return blob ? new File([blob], jpegName(file.name), { type: "image/jpeg" }) : null;
  } catch {
    return null; // format non décodable par ce navigateur
  }
}

export async function heicToJpeg(file: File): Promise<{ ok: true; file: File } | { ok: false; error: string }> {
  const local = await decodeInBrowser(file);
  if (local) return { ok: true, file: local };
  const data = new FormData();
  data.set("file", file);
  try {
    const result = await convertHeicAction(data);
    if (!result.ok) return result;
    const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
    return { ok: true, file: new File([bytes], jpegName(file.name), { type: "image/jpeg" }) };
  } catch {
    return { ok: false, error: "Conversion de la photo HEIC impossible (connexion ?). Réessayez, ou envoyez-la en JPEG." };
  }
}
