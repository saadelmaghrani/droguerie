// Réduction d'une image DANS LE NAVIGATEUR avant envoi (canvas) : envoi léger, plusieurs images par requête
// possibles (bannière : jusqu'à 3). Orientation de l'appareil photo respectée, fond blanc (JPEG).
// Image déjà assez petite, ou illisible par le navigateur (ex. HEIC) : fichier d'origine renvoyé tel quel
// (le serveur l'accepte ou explique pourquoi).
export async function shrinkImage(file: File, maxSide: number, quality = 0.9): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1.5 * 1024 * 1024) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}
