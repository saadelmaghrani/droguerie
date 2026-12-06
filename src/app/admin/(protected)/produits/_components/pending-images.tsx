"use client";

// Photos choisies AVANT la création du produit (fiche « Nouveau produit ») — mode MANUEL :
// chaque photo est montrée et sera enregistrée telle qu'envoyée (aucun fond blanc, aucune IA).
// Les fichiers restent dans le navigateur ; product-form.tsx les envoie dans cet ordre juste après
// la création (la 1re devient la photo principale). Rotation : montrée tout de suite dans l'aperçu, appliquée par
// le serveur à l'envoi (après « Créer le produit ») — rien n'est écrit sur le disque avant.
import { useEffect, useRef, useState } from "react";
import { Download, Maximize2, RefreshCw, RotateCcw, RotateCw, Star, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { nextRotation, type QuarterTurn } from "@/lib/image-rotation";
import { productImageFileName } from "@/lib/media";
import { ImageDropzone, useImagePicker } from "../../_components/image-dropzone";
import { MontageTool, type CreatedMontage } from "./montage-tool";
import { downloadImage, localFileExtension, PhotoPreviewDialog, rotationStyle } from "./photo-preview";

/** `montage` : montage « produit d'origine » (montage-tool.tsx), enregistré comme le fond blanc automatique. */
export type PendingImage = { id: string; file: File; previewUrl: string; rotation: QuarterTurn; label?: string; montage?: boolean };

/** Montages obtenus → photos en attente (comme une photo ajoutée à la main). */
export const pendingFromMontages = (montages: CreatedMontage[]): PendingImage[] =>
  montages.map((m) => ({ id: crypto.randomUUID(), file: m.file, previewUrl: URL.createObjectURL(m.file), rotation: 0, label: m.label, montage: true }));


const MAX = 3;

function PendingSlot({
  image,
  index,
  fileName,
  disabled,
  onPrimary,
  onReplace,
  onRemove,
  onRotate,
  onPreview,
}: {
  image: PendingImage;
  index: number;
  fileName: string;
  disabled: boolean;
  onPrimary: () => void;
  onReplace: (file: File) => void;
  onRemove: () => void;
  onRotate: (direction: "left" | "right") => void;
  onPreview: () => void;
}) {
  const picker = useImagePicker(onReplace);
  const position = index + 1;
  return (
    <li className="grid min-w-0 content-start gap-2">
      <div className="group relative aspect-square overflow-hidden rounded-lg border bg-white">
        {/* Clic sur la photo : aperçu en grand (jamais de remplacement involontaire). */}
        <button
          type="button"
          onClick={onPreview}
          className="absolute inset-0 z-0 cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          aria-label={`Agrandir la photo ${position}`}
        />
        {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:), non optimisable */}
        <img
          src={image.previewUrl}
          alt={`Photo ${position} : ${image.label ?? image.file.name}`}
          className="pointer-events-none absolute inset-0 size-full object-contain"
          style={rotationStyle(image.rotation)}
        />
        {index === 0 && (
          <Badge className="absolute left-2 top-2 gap-1">
            <Star className="size-3" aria-hidden />
            Principale
          </Badge>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-0.5" role="toolbar" aria-label={`Actions de la photo ${position}`}>
        {picker.input}
        <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} onClick={() => onRotate("left")} aria-label={`Pivoter la photo ${position} de 90° vers la gauche`} title="Pivoter à gauche (90°)">
          <RotateCcw aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} onClick={() => onRotate("right")} aria-label={`Pivoter la photo ${position} de 90° vers la droite`} title="Pivoter à droite (90°)">
          <RotateCw aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onPreview} aria-label={`Agrandir la photo ${position}`} title="Voir en grand">
          <Maximize2 aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => downloadImage(image.previewUrl, image.rotation, fileName)}
          aria-label={`Télécharger la photo ${position} (${fileName})`}
          title="Télécharger"
        >
          <Download aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} onClick={picker.open} aria-label={`Remplacer la photo ${position}`} title="Remplacer">
          <RefreshCw aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          onClick={onRemove}
          aria-label={`Retirer la photo ${position}`}
          title="Retirer"
          className="ml-auto text-destructive hover:text-destructive"
        >
          <X aria-hidden />
        </Button>
      </div>
      {index > 0 && (
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onPrimary} className="h-auto justify-start py-1.5 text-left whitespace-normal">
          <Star aria-hidden />
          Définir comme principale
        </Button>
      )}
    </li>
  );
}

export function PendingImages({
  images,
  onChange,
  disabled,
  productSlug,
  productName,
}: {
  images: PendingImage[];
  /** Setter d'état React : accepte aussi une fonction (montage terminé pendant une autre modification). */
  onChange: (images: PendingImage[] | ((current: PendingImage[]) => PendingImage[])) => void;
  disabled: boolean;
  /** Slug en cours de saisie : nom des fichiers téléchargés. */
  productSlug: string;
  /** Nom en cours de saisie : un seul exemplaire gardé dans les montages, sauf lot / pack. */
  productName: string;
}) {
  const [previewId, setPreviewId] = useState<string | null>(null);
  // Libère les aperçus (URL locales) quand on quitte la page.
  const latest = useRef(images);
  useEffect(() => {
    latest.current = images;
  }, [images]);
  useEffect(() => {
    // Page de nouveau, affichée (« Précédent » : Next.js cache la page quittée sans la détruire) ou composant remonté :
    // les aperçus libérés au masquage sont recréés depuis les fichiers, toujours en mémoire.
    if (latest.current.length) onChange((current) => current.map((i) => ({ ...i, previewUrl: URL.createObjectURL(i.file) })));
    return () => latest.current.forEach((i) => URL.revokeObjectURL(i.previewUrl));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- à l'affichage et au masquage seulement
  }, []);

  const add = (file: File) =>
    onChange([...images, { id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file), rotation: 0 as const }].slice(0, MAX));
  const remove = (image: PendingImage) => {
    URL.revokeObjectURL(image.previewUrl);
    onChange(images.filter((i) => i.id !== image.id));
  };
  const replace = (image: PendingImage, file: File) => {
    URL.revokeObjectURL(image.previewUrl);
    onChange(images.map((i) => (i.id === image.id ? { id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file), rotation: 0 as const } : i)));
  };
  // La photo choisie passe en 1re position ; les autres gardent leur ordre.
  const makePrimary = (image: PendingImage) => onChange([image, ...images.filter((i) => i.id !== image.id)]);
  const rotate = (image: PendingImage, direction: "left" | "right") =>
    onChange(images.map((i) => (i.id === image.id ? { ...i, rotation: nextRotation(i.rotation, direction) } : i)));
  const fileNameOf = (image: PendingImage, index: number) => productImageFileName(productSlug, index, localFileExtension(image.file, image.rotation));
  const previewIndex = images.findIndex((i) => i.id === previewId);
  const previewImage = previewIndex >= 0 ? images[previewIndex]! : null;

  return (
    <div className="grid gap-3">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {images.map((image, index) => (
          <PendingSlot
            key={image.id}
            image={image}
            index={index}
            disabled={disabled}
            onPrimary={() => makePrimary(image)}
            onReplace={(file) => replace(image, file)}
            onRemove={() => remove(image)}
            onRotate={(direction) => rotate(image, direction)}
            onPreview={() => setPreviewId(image.id)}
            fileName={fileNameOf(image, index)}
          />
        ))}
        {images.length < MAX && (
          <li>
            <ImageDropzone
              label="Ajouter une photo"
              hint="Glissez-déposez ou cliquez · JPEG, PNG, WebP · 8 Mo max"
              pending={false}
              disabled={disabled}
              onFile={add}
              className="aspect-square w-full"
            />
          </li>
        )}
      </ul>
      <p className="text-xs text-muted-foreground">
        Jusqu&apos;à {MAX} photos, enregistrées telles quelles ; la 1re est la principale. Rotations appliquées à la création du
        produit.
      </p>
      <MontageTool
        sources={images.map((i) => ({ id: i.id, label: i.label ?? i.file.name, thumb: i.previewUrl, rotation: i.rotation, load: async () => i.file }))}
        room={MAX - images.length}
        productName={productName}
        disabled={disabled}
        onCreated={(montages) => onChange((current) => [...current, ...pendingFromMontages(montages)].slice(0, MAX))}
      />
      <PhotoPreviewDialog
        photo={
          previewImage && {
            src: previewImage.previewUrl,
            rotation: previewImage.rotation,
            title: `${previewIndex === 0 ? "Photo principale" : `Photo ${previewIndex + 1}`} (pas encore enregistrée)`,
            description: previewImage.rotation
              ? `${previewImage.label ?? previewImage.file.name} · rotation de ${previewImage.rotation}° appliquée à la création du produit.`
              : (previewImage.label ?? previewImage.file.name),
            alt: `Photo ${previewIndex + 1} : ${previewImage.label ?? previewImage.file.name}`,
            fileName: fileNameOf(previewImage, previewIndex),
          }
        }
        onClose={() => setPreviewId(null)}
      />
    </div>
  );
}
