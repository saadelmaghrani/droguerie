// Photo HEIC / HEIF (iPhone) → JPEG dans le navigateur, AVANT tout le reste (aperçu, rotation, envoi) :
//   1. le navigateur la décode lui-même (Safari sur Mac / iPhone ; createImageBitmap, sinon <img>) : canvas → JPEG,
//      orientation de l'appareil appliquée, 4096 px max, qualité réduite si besoin pour rester sous 8 Mo, aucune
//      métadonnée copiée (ni EXIF ni GPS) ;
//   2. sinon (Chrome, Firefox) : conversion par le serveur, SEULEMENT s'il a le codec HEIC (demandé d'abord, sans
//      envoyer la photo) ;
//   3. sinon : message clair (HEIC_UNSUPPORTED_MESSAGE : ouvrir dans Safari, ou iPhone en « Le plus compatible »).
import { encodeWithinLimit, HEIC_CONVERT_MAX_SIDE, HEIC_UNSUPPORTED_MESSAGE } from "@/lib/media";
import { convertHeicAction, heicServerSupportAction } from "@/server/media/heic-actions";

const jpegName = (name: string) => `${name.replace(/\.(heic|heif)$/i, "") || "photo"}.jpg`;

/** Décodage par le navigateur : createImageBitmap (orientation EXIF appliquée), sinon un élément <img>. */
async function decodeImage(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void } | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  } catch {
    // Certains navigateurs affichent le HEIC dans une image sans l'accepter dans createImageBitmap.
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // orientation de l'appareil appliquée par défaut (image-orientation: from-image)
    if (!img.naturalWidth) return null;
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

async function convertInBrowser(file: File): Promise<File | null> {
  const decoded = await decodeImage(file);
  if (!decoded) return null;
  try {
    const scale = Math.min(1, HEIC_CONVERT_MAX_SIDE / Math.max(decoded.width, decoded.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(decoded.width * scale);
    canvas.height = Math.round(decoded.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff"; // JPEG sans transparence
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);
    const blob = await encodeWithinLimit((quality) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality)));
    return blob ? new File([blob], jpegName(file.name), { type: "image/jpeg" }) : null;
  } catch {
    return null;
  } finally {
    decoded.release();
  }
}

/** Le serveur sait-il décoder le HEIC ? Demandé une fois par page. */
let serverSupport: Promise<boolean> | null = null;
const serverCanDecode = () => (serverSupport ??= heicServerSupportAction().catch(() => ((serverSupport = null), false)));

export async function heicToJpeg(file: File): Promise<{ ok: true; file: File } | { ok: false; error: string }> {
  const local = await convertInBrowser(file);
  if (local) return { ok: true, file: local };
  if (!(await serverCanDecode())) return { ok: false, error: HEIC_UNSUPPORTED_MESSAGE };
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
