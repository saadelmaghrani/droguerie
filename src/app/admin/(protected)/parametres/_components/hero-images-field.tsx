"use client";

// Images de la bannière (Paramètres › Bannière) : jusqu'à 3, dans l'ordre d'affichage (la 1re s'affiche d'abord,
// les suivantes tournent en fondu). BROUILLON : ajouter, retirer ou déplacer ne change rien sur le site ;
// tout est appliqué au clic sur « Enregistrer », « Annuler » abandonne (src/lib/hero-images.ts).
// Les adresses d'aperçu (blob:) des fichiers choisis sont créées et libérées par settings-form.tsx.
import Image from "next/image";
import { ArrowLeft, ArrowRight, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HERO_IMAGES_MAX, type HeroDraftItem } from "@/lib/hero-images";
import { mediaUrl } from "@/lib/media";
import { ImageDropzone } from "../../_components/image-dropzone";

export function HeroImagesField({
  items,
  dirty,
  onAdd,
  onRemove,
  onMove,
  onRestore,
  disabled,
  error,
}: {
  items: HeroDraftItem[];
  /** Différent de la bannière enregistrée. */
  dirty: boolean;
  onAdd: (file: File) => void;
  onRemove: (index: number) => void;
  onMove: (index: number, step: -1 | 1) => void;
  /** Revenir aux images enregistrées. */
  onRestore: () => void;
  disabled: boolean;
  error?: string;
}) {
  const full = items.length >= HERO_IMAGES_MAX;
  return (
    <div className="grid gap-2" data-hero-images data-count={items.length}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">Images de la bannière</span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {items.length}/{HERO_IMAGES_MAX}
        </span>
      </div>
      {items.length > 0 && (
        <ol className="grid gap-2 sm:grid-cols-3" aria-label="Images de la bannière, dans l'ordre d'affichage">
          {items.map((item, index) => (
            <li key={item.id} className="grid gap-1.5" data-hero-item={item.kind}>
              <div className="relative aspect-[16/7] overflow-hidden rounded-lg border bg-muted">
                <Image
                  src={item.kind === "saved" ? mediaUrl(item.key, 800) : item.previewUrl}
                  alt={`Image ${index + 1} de la bannière`}
                  fill
                  sizes="200px"
                  unoptimized
                  className="object-cover"
                />
                <span className="absolute top-1 left-1 rounded bg-black/65 px-1.5 text-xs font-medium text-white tabular-nums">{index + 1}</span>
                {item.kind === "new" && <span className="absolute top-1 right-1 rounded bg-amber-500 px-1.5 text-xs font-medium text-white">Nouvelle</span>}
              </div>
              <div className="flex items-center justify-center gap-0.5">
                <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || index === 0} onClick={() => onMove(index, -1)} aria-label={`Placer l'image ${index + 1} avant`} title="Avant">
                  <ArrowLeft aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled || index === items.length - 1}
                  onClick={() => onMove(index, 1)}
                  aria-label={`Placer l'image ${index + 1} après`}
                  title="Après"
                >
                  <ArrowRight aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled}
                  onClick={() => onRemove(index)}
                  aria-label={`Retirer l'image ${index + 1}`}
                  title="Retirer"
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {full ? (
        <p className="text-xs text-muted-foreground" data-hero-full>
          {HERO_IMAGES_MAX} images au maximum : retirez-en une pour en ajouter une autre.
        </p>
      ) : (
        <ImageDropzone
          label={items.length === 0 ? "Ajouter une image" : "Ajouter une autre image"}
          hint="Format paysage, 1600 px de large au moins (8 Mo max)."
          pending={false}
          disabled={disabled}
          onFile={onAdd}
          className={items.length === 0 ? "aspect-[16/6] max-w-md" : "h-24 max-w-md"}
        />
      )}
      {dirty ? (
        <p className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-amber-800" data-unsaved>
          Modifications de la bannière appliquées au clic sur « Enregistrer ».
          <button type="button" onClick={onRestore} disabled={disabled} className="inline-flex items-center gap-1 underline underline-offset-2 hover:no-underline">
            <RotateCcw className="size-3" aria-hidden />
            Rétablir
          </button>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Jusqu&apos;à {HERO_IMAGES_MAX} images, affichées à tour de rôle dans cet ordre (une seule : image fixe).
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
