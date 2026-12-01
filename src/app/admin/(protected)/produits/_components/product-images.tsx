"use client";

// Les 3 emplacements photo d'un produit : 1 = principale, 2 et 3 = secondaires.
// Par photo : aperçu en grand (clic sur la photo ou loupe), rotation 90° enregistrée sur le fichier, téléchargement,
// ordre, remplacement, suppression.
import Image from "next/image";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Download, Loader2, Maximize2, RefreshCw, RotateCcw, RotateCw, Sparkles, Star, Trash2, Undo2, Wand2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { mediaUrl, productImageFileName } from "@/lib/media";
import {
  moveProductImage,
  removeProductImage,
  replaceProductImageFile,
  restoreOriginalProductImage,
  rotateProductImage,
  setPrimaryProductImage,
  uploadProductImage,
} from "@/server/products/image-actions";
import { ImageDropzone, useImagePicker } from "../../_components/image-dropzone";

export type ProductImage = {
  id: string;
  position: number;
  storageKey: string;
  width: number;
  height: number;
  source?: "ORIGINAL" | "ENHANCED" | "AI_STUDIO" | "AI_GENERATED";
  /** Renseignée quand la photo affichée est la version fond blanc (IA) : l'originale est conservée. */
  originalStorageKey?: string | null;
};
type Result = { ok: boolean; message: string };

const SLOTS = [0, 1, 2] as const;

export function ProductImages({
  productId,
  productName,
  productSlug,
  images,
  demo = false,
}: {
  productId: string;
  productName: string;
  /** Slug enregistré : nom des fichiers téléchargés (« <slug>-1.webp »). */
  productSlug: string;
  images: ProductImage[];
  /** Mode présentation client : aucune mention de l'IA (badges, « Revenir à la photo d'origine »). */
  demo?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null); // "upload" ou id de la photo
  const [toDelete, setToDelete] = useState<ProductImage | null>(null);
  const [preview, setPreview] = useState<ProductImage | null>(null);
  const byPosition = new Map(images.map((i) => [i.position, i]));
  const firstFree = SLOTS.find((p) => !byPosition.has(p));

  function run(tag: string, action: () => Promise<Result>, after?: () => void) {
    setBusy(tag);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) toast.success(result.message);
        else toast.error(result.message);
        after?.();
      } catch {
        toast.error("Envoi impossible. Vérifiez la connexion et réessayez.");
      } finally {
        setBusy(null);
      }
    });
  }

  const withFile = (file: File) => {
    const data = new FormData();
    data.set("file", file);
    return data;
  };

  return (
    <div className="grid gap-3">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Photos du produit">
        {SLOTS.map((position) => {
          const image = byPosition.get(position);
          return (
            <li key={position} className="grid min-w-0 content-start gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {position === 0 ? "Photo principale" : `Photo ${position + 1}`}
              </span>
              {image ? (
                <FilledSlot
                  image={image}
                  productName={productName}
                  fileName={productImageFileName(productSlug, position)}
                  busy={isPending && busy === image.id}
                  disabled={isPending}
                  onReplace={(file) => run(image.id, () => replaceProductImageFile(image.id, withFile(file)))}
                  onPrimary={() => run(image.id, () => setPrimaryProductImage(image.id))}
                  onMove={(direction) => run(image.id, () => moveProductImage(image.id, direction))}
                  onRotate={(direction) => run(image.id, () => rotateProductImage(image.id, direction))}
                  onPreview={() => setPreview(image)}
                  onDelete={() => setToDelete(image)}
                  onRestore={demo ? undefined : () => run(image.id, () => restoreOriginalProductImage(image.id))}
                  canMoveLeft={position > 0}
                  canMoveRight={byPosition.has(position + 1)}
                />
              ) : position === firstFree ? (
                <ImageDropzone
                  label="Ajouter une photo"
                  hint="Glissez-déposez ou cliquez · JPEG, PNG, WebP · 8 Mo max"
                  pending={isPending && busy === "upload"}
                  disabled={isPending}
                  onFile={(file) => run("upload", () => uploadProductImage(productId, withFile(file)))}
                  className="aspect-square"
                />
              ) : (
                <div className="aspect-square rounded-lg border border-dashed bg-muted/20" aria-hidden />
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Jusqu&apos;à 3 photos, enregistrées telles que vous les envoyez. La photo principale (la première) est affichée dans le
        catalogue : utilisez « Définir comme principale », les flèches pour changer l&apos;ordre, ou remplacez / supprimez une
        photo. Cliquez sur une photo pour la voir en grand ; les boutons de rotation la redressent sur le site. Les
        métadonnées (dont la position GPS) sont retirées à l&apos;envoi.
      </p>

      {/* Photo à jour même après une rotation pendant l'aperçu (mêmes id, nouvelle clé). */}
      <PhotoPreview
        image={preview ? (images.find((i) => i.id === preview.id) ?? null) : null}
        productName={productName}
        fileName={preview ? productImageFileName(productSlug, images.find((i) => i.id === preview.id)?.position ?? preview.position) : ""}
        onClose={() => setPreview(null)}
      />

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && !isPending && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette photo ?</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete?.position === 0 && images.length > 1
                ? "C'est la photo principale : la photo suivante la remplacera. "
                : ""}
              Cette action est définitive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Annuler</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={isPending}
              onClick={() => toDelete && run(toDelete.id, () => removeProductImage(toDelete.id), () => setToDelete(null))}
            >
              {isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Supprimer
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function FilledSlot({
  image,
  productName,
  fileName,
  busy,
  disabled,
  onReplace,
  onPrimary,
  onMove,
  onRotate,
  onPreview,
  onDelete,
  onRestore,
  canMoveLeft,
  canMoveRight,
}: {
  image: ProductImage;
  productName: string;
  fileName: string;
  busy: boolean;
  disabled: boolean;
  onReplace: (file: File) => void;
  onPrimary: () => void;
  onMove: (direction: "left" | "right") => void;
  onRotate: (direction: "left" | "right") => void;
  onPreview: () => void;
  onDelete: () => void;
  /** Absent (mode présentation client) : badges IA / fond blanc et retour à l'originale masqués. */
  onRestore?: () => void;
  canMoveLeft: boolean;
  canMoveRight: boolean;
}) {
  const picker = useImagePicker(onReplace);
  const position = image.position + 1;

  return (
    <div className="grid min-w-0 gap-2">
      <div className="group relative aspect-square overflow-hidden rounded-lg border bg-white">
        {/* Clic sur la photo : aperçu en grand (jamais de remplacement involontaire). */}
        <button
          type="button"
          onClick={onPreview}
          className="absolute inset-0 z-0 cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          aria-label={`Agrandir la photo ${position}`}
        />
        <Image
          src={mediaUrl(image.storageKey, 800)}
          alt={`${productName} — photo ${position}`}
          fill
          sizes="(min-width: 640px) 240px, 100vw"
          unoptimized // tailles déjà générées en WebP par le serveur (320 / 800 / 1600)
          className="pointer-events-none object-contain"
        />
        <span
          className="pointer-events-none absolute top-2 right-2 inline-flex size-7 items-center justify-center rounded-md bg-background/85 text-foreground shadow-sm ring-1 ring-foreground/10 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
          aria-hidden
        >
          <Maximize2 className="size-3.5" />
        </span>
        {image.position === 0 && (
          <Badge className="absolute top-2 left-2">
            <Star className="size-3" aria-hidden />
            Principale
          </Badge>
        )}
        {onRestore && image.originalStorageKey && image.source !== "AI_GENERATED" && (
          <Badge variant="secondary" className="absolute right-2 bottom-2">
            <Wand2 className="size-3" aria-hidden />
            Fond blanc auto
          </Badge>
        )}
        {onRestore && image.source === "AI_GENERATED" && (
          <Badge variant="secondary" className="absolute right-2 bottom-2">
            <Sparkles className="size-3" aria-hidden />
            Générée par l&apos;IA
          </Badge>
        )}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/70">
            <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Traitement en cours" />
          </div>
        )}
      </div>
      {/* Barre d'actions sur 2 rangées fixes (identiques sur ordinateur et mobile) :
          1. ordre et orientation ; 2. aperçu, téléchargement, remplacement | suppression. */}
      <div className="grid gap-0.5" role="toolbar" aria-label={`Actions de la photo ${position}`}>
        {picker.input}
        <div className="flex items-center gap-0.5">
          <IconAction label={`Déplacer la photo ${position} vers la gauche`} title="Vers la gauche" disabled={disabled || !canMoveLeft} onClick={() => onMove("left")}>
            <ArrowLeft aria-hidden />
          </IconAction>
          <IconAction label={`Déplacer la photo ${position} vers la droite`} title="Vers la droite" disabled={disabled || !canMoveRight} onClick={() => onMove("right")}>
            <ArrowRight aria-hidden />
          </IconAction>
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          <IconAction label={`Pivoter la photo ${position} de 90° vers la gauche`} title="Pivoter à gauche (90°)" disabled={disabled} onClick={() => onRotate("left")}>
            <RotateCcw aria-hidden />
          </IconAction>
          <IconAction label={`Pivoter la photo ${position} de 90° vers la droite`} title="Pivoter à droite (90°)" disabled={disabled} onClick={() => onRotate("right")}>
            <RotateCw aria-hidden />
          </IconAction>
        </div>
        <div className="flex items-center gap-0.5">
          <IconAction label={`Agrandir la photo ${position}`} title="Voir en grand" disabled={false} onClick={onPreview}>
            <Maximize2 aria-hidden />
          </IconAction>
          <Button asChild variant="ghost" size="icon-sm" title="Télécharger">
            <a href={mediaUrl(image.storageKey, "orig")} download={fileName} aria-label={`Télécharger la photo ${position} (${fileName})`}>
              <Download aria-hidden />
            </a>
          </Button>
          <IconAction label={`Remplacer la photo ${position}`} title="Remplacer" disabled={disabled} onClick={picker.open}>
            <RefreshCw aria-hidden />
          </IconAction>
          <IconAction
            label={`Supprimer la photo ${position}`}
            title="Supprimer"
            disabled={disabled}
            onClick={onDelete}
            className="ml-auto text-destructive hover:text-destructive"
          >
            <Trash2 aria-hidden />
          </IconAction>
        </div>
      </div>
      {image.position !== 0 && (
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onPrimary} className="h-auto justify-start py-1.5 text-left whitespace-normal">
          <Star aria-hidden />
          Définir comme principale
        </Button>
      )}
      {onRestore && image.originalStorageKey && (
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={onRestore} className="h-auto justify-start py-1.5 text-left whitespace-normal">
          <Undo2 aria-hidden />
          Revenir à la photo d&apos;origine
        </Button>
      )}
    </div>
  );
}

function IconAction({
  label,
  title,
  disabled,
  onClick,
  className,
  children,
}: {
  label: string;
  title: string;
  disabled: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} onClick={onClick} aria-label={label} title={title} className={className}>
      {children}
    </Button>
  );
}

/** Aperçu en grand (version la plus grande conservée, 2400 px max) : Échap ou × pour fermer. */
function PhotoPreview({
  image,
  productName,
  fileName,
  onClose,
}: {
  image: ProductImage | null;
  productName: string;
  fileName: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={image !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-3 sm:max-w-5xl">
        {image && (
          <>
            <DialogHeader className="pr-8">
              <DialogTitle>
                {image.position === 0 ? "Photo principale" : `Photo ${image.position + 1}`} — {productName}
              </DialogTitle>
              <DialogDescription>
                {image.width} × {image.height} px d&apos;origine · affichée ici en haute définition (2400 px max).
              </DialogDescription>
            </DialogHeader>
            <div className="flex min-h-0 items-center justify-center overflow-hidden rounded-lg bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#fff_0%_50%)] bg-[length:20px_20px]">
              {/* Version « orig » : contrôle de la netteté sans la compression des vignettes. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={image.storageKey}
                src={mediaUrl(image.storageKey, "orig")}
                alt={`${productName} — photo ${image.position + 1}`}
                width={image.width}
                height={image.height}
                className="max-h-[calc(100dvh-12rem)] w-auto max-w-full object-contain"
              />
            </div>
            <div className="flex justify-end">
              <Button asChild variant="outline" size="sm">
                <a href={mediaUrl(image.storageKey, "orig")} download={fileName}>
                  <Download aria-hidden />
                  Télécharger ({fileName})
                </a>
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
