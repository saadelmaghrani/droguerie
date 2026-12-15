"use client";

// Les 3 emplacements photo d'un produit : 1 = principale, 2 et 3 = secondaires.
// Par photo : aperçu en grand (clic sur la photo ou loupe), téléchargement, ordre, remplacement, suppression
// (appliqués tout de suite) et rotation 90° EN ATTENTE : aperçu immédiat, fichiers pivotés seulement quand le
// produit est enregistré (product-form.tsx → saveProduct). Quitter sans enregistrer ne change rien.
import Image from "next/image";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Download, Film, Loader2, Maximize2, RefreshCw, RotateCcw, RotateCw, Sparkles, Star, Trash2, Undo2, Wand2 } from "lucide-react";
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
import type { QuarterTurn } from "@/lib/image-rotation";
import { mediaUrl, productImageFileName } from "@/lib/media";
import {
  createProductBannerAction,
  moveProductImage,
  removeProductImage,
  replaceProductImageFile,
  restoreOriginalProductImage,
  setPrimaryProductImage,
  uploadProductImage,
} from "@/server/products/image-actions";
import { ImageDropzone, useImagePicker } from "../../_components/image-dropzone";
import { loadUrl, MontageTool, type CreatedMontage } from "./montage-tool";
import { ProductBannerPreview } from "./product-banner-preview";
import { downloadImage, PhotoPreviewDialog, rotationStyle } from "./photo-preview";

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
  rotations,
  onRotate,
  demo = false,
  banner = null,
}: {
  productId: string;
  productName: string;
  /** Slug enregistré : nom des fichiers téléchargés (« <slug>-1.webp »). */
  productSlug: string;
  images: ProductImage[];
  /** Rotations en attente, par clé de stockage (état du formulaire, appliquées à l'enregistrement). */
  rotations: Record<string, QuarterTurn>;
  onRotate: (storageKey: string, direction: "left" | "right") => void;
  /** Mode présentation client : aucune mention de l'IA (badges, « Revenir à la photo d'origine »). */
  demo?: boolean;
  /** Bannière animée (photos réelles, sans IA) déjà créée, sinon null. */
  banner?: { url: string; format: "gif" | "webp" } | null;
}) {
  const [isPending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null); // "upload" ou id de la photo
  const [toDelete, setToDelete] = useState<ProductImage | null>(null);
  const [preview, setPreview] = useState<ProductImage | null>(null);
  const [bannerNow, setBannerNow] = useState(banner);
  const byPosition = new Map(images.map((i) => [i.position, i]));
  // Bannière SANS IA : photos réelles seulement (les mises en scène générées par l'IA sont exclues).
  const realPhotos = images.filter((i) => i.source !== "AI_GENERATED").length;
  const pendingRotation = images.some((i) => (rotations[i.storageKey] ?? 0) !== 0);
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

  // Montages « produit d'origine » : ajoutés tout de suite, comme « Ajouter une photo » (1er emplacement libre).
  async function addMontages(montages: CreatedMontage[]) {
    setBusy("upload");
    let added = 0;
    try {
      for (const montage of montages) {
        const data = withFile(montage.file);
        data.set("montage", "1");
        const result = await uploadProductImage(productId, data);
        if (!result.ok) {
          toast.error(result.message);
          break;
        }
        added++;
      }
      if (added > 0) toast.success(added > 1 ? `${added} montages ajoutés aux photos.` : "Montage ajouté aux photos.");
    } catch {
      toast.error("Envoi impossible. Vérifiez la connexion et réessayez.");
    } finally {
      setBusy(null);
    }
  }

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
                  rotation={rotations[image.storageKey] ?? 0}
                  onRotate={(direction) => onRotate(image.storageKey, direction)}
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
      <MontageTool
        sources={[...images]
          .sort((a, b) => a.position - b.position)
          .map((image) => ({
            id: image.id,
            label: image.position === 0 ? "Photo principale" : `Photo ${image.position + 1}`,
            thumb: mediaUrl(image.storageKey, 320),
            rotation: rotations[image.storageKey] ?? 0,
            load: loadUrl(mediaUrl(image.storageKey, "orig")),
          }))}
        room={SLOTS.length - images.length}
        productName={productName}
        disabled={isPending || busy !== null}
        onCreated={addMontages}
      />
      <p className="text-xs text-muted-foreground">
        Jusqu&apos;à 3 photos, enregistrées telles quelles ; la 1re est la principale. Rotations appliquées à
        l&apos;enregistrement. Métadonnées (dont GPS) retirées à l&apos;envoi.
      </p>
      <div className="grid gap-2 rounded-lg border p-3" data-banner-panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-sm font-medium">
            <Film className="size-4 text-muted-foreground" aria-hidden />
            Bannière animée
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending || busy !== null || realPhotos < 2 || pendingRotation}
            onClick={() =>
              run("banner", async () => {
                const result = await createProductBannerAction(productId);
                if (result.ok) setBannerNow(result.banner);
                return result;
              })
            }
          >
            {busy === "banner" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Film className="size-4" aria-hidden />}
            {bannerNow ? "Recréer la bannière" : "Créer la bannière animée"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {realPhotos < 2
            ? "Ajoutez au moins 2 photos réelles du produit pour créer une bannière (960 × 480, fondu entre vos photos)."
            : pendingRotation
              ? "Enregistrez d'abord les rotations en attente : la bannière utilise les photos enregistrées."
              : "Fondu entre vos photos réelles enregistrées (3 au plus, dans l'ordre), sur fond blanc 960 × 480. Gratuit, sans IA."}
        </p>
        {bannerNow && <ProductBannerPreview url={bannerNow.url} format={bannerNow.format} fileName={productSlug} />}
      </div>


      {/* Photo à jour (mêmes id, contenu éventuellement déplacé / remplacé) avec sa rotation en attente. */}
      <PhotoPreviewDialog
        photo={(() => {
          const image = preview ? images.find((i) => i.id === preview.id) : undefined;
          if (!image) return null;
          const rotation = rotations[image.storageKey] ?? 0;
          return {
            src: mediaUrl(image.storageKey, "orig"),
            rotation,
            title: `${image.position === 0 ? "Photo principale" : `Photo ${image.position + 1}`} — ${productName}`,
            description: rotation
              ? `Rotation de ${rotation}° en attente : appliquée au fichier quand vous enregistrez le produit.`
              : `${image.width} × ${image.height} px d'origine · affichée ici en haute définition (2400 px max).`,
            alt: `${productName} — photo ${image.position + 1}`,
            fileName: productImageFileName(productSlug, image.position),
          };
        })()}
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
  rotation,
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
  rotation: QuarterTurn;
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
          loading={position === 1 ? "eager" : "lazy"} // photo principale : visible dès l'ouverture de la fiche
          unoptimized // tailles déjà générées en WebP par le serveur (320 / 800 / 1600)
          className="pointer-events-none object-contain"
          style={rotationStyle(rotation)}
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
        {rotation !== 0 && (
          <Badge variant="outline" className="pointer-events-none absolute bottom-2 left-2 bg-background/90" title="Appliquée quand vous enregistrez le produit">
            <RotateCw className="size-3" aria-hidden />
            {rotation}° · à enregistrer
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
          <IconAction
            label={`Télécharger la photo ${position} (${fileName})`}
            title="Télécharger"
            disabled={false}
            onClick={() => downloadImage(mediaUrl(image.storageKey, "orig"), rotation, fileName)}
          >
            <Download aria-hidden />
          </IconAction>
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
