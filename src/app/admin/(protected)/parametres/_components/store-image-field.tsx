"use client";

// Logo ou image de bannière dans une fenêtre des Paramètres. BROUILLON : choisir, remplacer ou retirer ne change
// rien sur le site ; tout est appliqué au clic sur « Enregistrer » (avec les autres champs), « Annuler » abandonne.
// Aperçu du fichier choisi : adresse locale (blob:) créée par le formulaire (settings-form.tsx), libérée par lui.
import Image from "next/image";
import { RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mediaUrl } from "@/lib/media";
import type { ImageDraft, StoreImageKind } from "@/lib/store-image-draft";
import { ImageDropzone, useImagePicker } from "../../_components/image-dropzone";

export function StoreImageField({
  kind,
  label,
  hint,
  savedKey,
  draft,
  onPick,
  onRemove,
  onRestore,
  disabled,
  error,
}: {
  kind: StoreImageKind;
  label: string;
  hint: string;
  /** Image enregistrée (null : aucune). */
  savedKey: string | null;
  draft: ImageDraft;
  onPick: (file: File) => void;
  onRemove: () => void;
  /** Revenir à l'image enregistrée (annule le choix en cours pour cette image seulement). */
  onRestore: () => void;
  disabled: boolean;
  error?: string;
}) {
  const picker = useImagePicker(onPick, { svg: kind === "logo" });
  const previewWidth = kind === "logo" ? 256 : 800;
  const src = draft.action === "replace" ? draft.previewUrl : draft.action === "keep" && savedKey ? mediaUrl(savedKey, previewWidth) : null;
  const unsaved =
    draft.action === "replace"
      ? "Nouvelle image : appliquée au clic sur « Enregistrer »."
      : draft.action === "remove"
        ? `${kind === "logo" ? "Le logo sera retiré" : "L'image sera retirée"} au clic sur « Enregistrer ».`
        : null;

  return (
    <div className="grid gap-2" data-store-image={kind} data-draft={draft.action}>
      <span className="text-sm font-medium">{label}</span>
      {src ? (
        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`relative overflow-hidden rounded-lg border bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#fff_0%_50%)] bg-[length:16px_16px] ${
              kind === "logo" ? "size-24" : "aspect-[16/6] w-full max-w-md"
            }`}
          >
            <Image src={src} alt={`${label} ${draft.action === "replace" ? "choisi" : "actuel"}`} fill sizes="448px" unoptimized className={kind === "logo" ? "object-contain p-2" : "object-cover"} />
          </div>
          <div className="flex gap-2">
            {picker.input}
            <Button type="button" variant="outline" size="sm" onClick={picker.open} disabled={disabled}>
              <RefreshCw className="size-3.5" aria-hidden />
              Remplacer
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onRemove} disabled={disabled} className="text-destructive hover:text-destructive">
              <Trash2 className="size-3.5" aria-hidden />
              Retirer
            </Button>
          </div>
        </div>
      ) : (
        <ImageDropzone
          label={`Ajouter ${kind === "logo" ? "un logo" : "une image"}`}
          hint={hint}
          pending={false}
          disabled={disabled}
          onFile={onPick}
          allowSvg={kind === "logo"}
          className={kind === "logo" ? "h-28 max-w-xs" : "aspect-[16/6] max-w-md"}
        />
      )}
      {unsaved ? (
        <p className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-amber-800" data-unsaved>
          {unsaved}
          {(savedKey || draft.action === "replace") && (
            <button type="button" onClick={onRestore} disabled={disabled} className="inline-flex items-center gap-1 underline underline-offset-2 hover:no-underline">
              <RotateCcw className="size-3" aria-hidden />
              {savedKey ? "Garder l'image actuelle" : "Ne pas ajouter"}
            </button>
          )}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
