"use client";

// Outils communs aux photos du formulaire produit (création et modification) :
// - aperçu en grand et téléchargement qui tiennent compte d'une rotation EN ATTENTE (pas encore enregistrée) :
//   l'image est pivotée dans le navigateur (canvas), sans rien envoyer au serveur ;
// - vignette pivotée instantanément (CSS).
import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { QuarterTurn } from "@/lib/image-rotation";

/** Extension d'une photo choisie mais pas encore envoyée : son format d'origine, ou WebP si elle est pivotée. */
export function localFileExtension(file: File, rotation: QuarterTurn): string {
  if (rotation) return "webp";
  return ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } as Record<string, string>)[file.type] ?? "jpg";
}

/** Style d'une vignette pivotée (conteneur carré + object-contain : l'image reste entière). */
export const rotationStyle = (rotation: QuarterTurn) =>
  rotation ? { transform: `rotate(${rotation}deg)`, transition: "transform 150ms ease-out" } : { transition: "transform 150ms ease-out" };

/** Image pivotée d'un quart de tour, rendue dans le navigateur (WebP qualité 0,92). */
export async function renderRotated(src: string, rotation: QuarterTurn): Promise<Blob> {
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  await image.decode();
  const swap = rotation === 90 || rotation === 270;
  const canvas = document.createElement("canvas");
  canvas.width = swap ? image.naturalHeight : image.naturalWidth;
  canvas.height = swap ? image.naturalWidth : image.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas"))), "image/webp", 0.92));
}

function clickDownload(href: string, fileName: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
}

/** Télécharge l'image telle qu'affichée (rotation en attente comprise). */
export async function downloadImage(src: string, rotation: QuarterTurn, fileName: string): Promise<void> {
  if (!rotation) return clickDownload(src, fileName);
  try {
    const url = URL.createObjectURL(await renderRotated(src, rotation));
    clickDownload(url, fileName);
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch {
    toast.error("Téléchargement impossible. Réessayez.");
  }
}

/** URL affichable de l'image pivotée (calculée seulement quand `active`) ; libérée automatiquement. */
function useRotatedUrl(src: string | null, rotation: QuarterTurn, active: boolean): string | null {
  const [rendered, setRendered] = useState<{ key: string; url: string } | null>(null);
  const key = `${src}|${rotation}`;
  useEffect(() => {
    if (!active || !src || !rotation) return;
    let url: string | null = null;
    let cancelled = false;
    renderRotated(src, rotation)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setRendered({ key, url });
      })
      .catch(() => !cancelled && toast.error("Aperçu impossible."));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [active, src, rotation, key]);
  if (!src) return null;
  if (!rotation) return src;
  return rendered?.key === key ? rendered.url : null;
}

/** Aperçu en grand (Échap ou × pour fermer) avec téléchargement de la version affichée. */
export function PhotoPreviewDialog({
  photo,
  onClose,
}: {
  photo: {
    src: string;
    rotation: QuarterTurn;
    title: string;
    description: string;
    alt: string;
    fileName: string;
  } | null;
  onClose: () => void;
}) {
  const url = useRotatedUrl(photo?.src ?? null, photo?.rotation ?? 0, photo !== null);
  return (
    <Dialog open={photo !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-3 sm:max-w-5xl">
        {photo && (
          <>
            <DialogHeader className="pr-8">
              <DialogTitle>{photo.title}</DialogTitle>
              <DialogDescription>{photo.description}</DialogDescription>
            </DialogHeader>
            <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-lg bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#fff_0%_50%)] bg-[length:20px_20px]">
              {url ? (
                // eslint-disable-next-line @next/next/no-img-element -- fichier local, blob: ou version « orig »
                <img key={url} src={url} alt={photo.alt} className="max-h-[calc(100dvh-12rem)] w-auto max-w-full object-contain" />
              ) : (
                <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Préparation de l'aperçu" />
              )}
            </div>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={() => downloadImage(photo.src, photo.rotation, photo.fileName)}>
                <Download aria-hidden />
                Télécharger ({photo.fileName})
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
