"use client";

// Image personnalisée d'une catégorie : fichier choisi (clic ou glisser-déposer).
// Rien n'est envoyé avant « Enregistrer » : le choix est gardé ici puis joint au formulaire
// (le serveur vérifie et convertit l'image).
// Sans image, le site affiche la photo d'un produit de la catégorie, sinon le pictogramme.
import { CircleAlert, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mediaUrl } from "@/lib/media";
import { ImageDropzone, useImagePicker } from "../../_components/image-dropzone";

export type ImageChoice = { kind: "keep" } | { kind: "remove" } | { kind: "file"; file: File; preview: string };

/** Empreinte du choix : le serveur la renvoie avec l'erreur, qui disparaît dès que le choix change. */
export function imageSignature(choice: ImageChoice): string {
  return choice.kind === "file" ? `file:${choice.file.name}:${choice.file.size}:${choice.file.lastModified}` : choice.kind;
}

/** Ajoute le choix d'image aux données du formulaire (au moment de l'envoi). */
export function appendImageChoice(formData: FormData, choice: ImageChoice) {
  formData.set("imageAction", choice.kind);
  formData.set("imageSignature", imageSignature(choice));
  if (choice.kind === "file") formData.set("imageFile", choice.file);
}

export function CategoryImageField({
  currentKey,
  choice,
  onChange,
  error,
  disabled,
}: {
  currentKey: string | null;
  choice: ImageChoice;
  onChange: (choice: ImageChoice) => void;
  error?: string;
  disabled: boolean;
}) {
  // Aperçu local du fichier choisi : adresse blob: libérée dès qu'un autre choix la remplace.
  const change = (next: ImageChoice) => {
    if (choice.kind === "file") URL.revokeObjectURL(choice.preview);
    onChange(next);
  };
  const pickFile = (file: File) => change({ kind: "file", file, preview: URL.createObjectURL(file) });
  const picker = useImagePicker(pickFile);

  const previewSrc = choice.kind === "file" ? choice.preview : choice.kind === "keep" && currentKey ? mediaUrl(currentKey, 320) : null;

  return (
    <fieldset className="grid gap-2" aria-describedby="cat-image-hint">
      <legend className="mb-2 text-sm font-medium">Image de la catégorie</legend>

      {previewSrc ? (
        <div className="flex flex-wrap items-start gap-3">
          <div className="relative aspect-[4/3] w-40 shrink-0 overflow-hidden rounded-lg border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local ou vignette déjà redimensionnée */}
            <img src={previewSrc} alt="Aperçu de l'image de la catégorie" className="size-full object-cover" />
          </div>
          <div className="grid gap-1.5">
            {picker.input}
            <Button type="button" variant="outline" size="sm" onClick={picker.open} disabled={disabled}>
              <RefreshCw className="size-3.5" aria-hidden />
              Remplacer
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => change(currentKey ? { kind: "remove" } : { kind: "keep" })}
              disabled={disabled}
              className="text-destructive hover:text-destructive"
            >
              <Trash2 className="size-3.5" aria-hidden />
              Retirer l&apos;image
            </Button>
            {choice.kind === "file" && currentKey && (
              <Button type="button" variant="ghost" size="sm" onClick={() => change({ kind: "keep" })} disabled={disabled}>
                <Undo2 className="size-3.5" aria-hidden />
                Garder l&apos;image actuelle
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          <ImageDropzone label="Choisir une image" hint="ou la glisser ici" pending={false} disabled={disabled} onFile={pickFile} className="h-28" />
          {choice.kind === "remove" && (
            <button
              type="button"
              onClick={() => change({ kind: "keep" })}
              disabled={disabled}
              className="inline-flex items-center gap-1.5 justify-self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
            >
              <Undo2 className="size-3" aria-hidden />
              Annuler le retrait de l&apos;image
            </button>
          )}
        </>
      )}

      {error ? (
        <p id="cat-image-error" role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : (
        <p id="cat-image-hint" className="text-xs text-muted-foreground">
          Facultative. Sans image, le site affiche la photo d&apos;un produit de la catégorie.
        </p>
      )}
    </fieldset>
  );
}
