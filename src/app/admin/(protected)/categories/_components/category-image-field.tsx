"use client";

// Image de la catégorie : fichier choisi (clic ou glisser-déposer) ou image PROPOSÉE par l'IA (« Générer avec l'IA »).
// Rien n'est appliqué avant « Enregistrer » : le choix est gardé ici puis joint au formulaire (le serveur vérifie
// et convertit le fichier ; pour l'IA, il ne reçoit que l'identifiant de la génération, qu'il revérifie).
// Une proposition de l'IA écartée (nouvelle génération, autre image, retrait) est supprimée tout de suite ; une
// proposition abandonnée (fenêtre fermée) l'est automatiquement après 24 h.
// Sans image, le site affiche la photo d'un produit de la catégorie, sinon le pictogramme.
import { useState, useTransition } from "react";
import { CircleAlert, Loader2, RefreshCw, Sparkles, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mediaUrl } from "@/lib/media";
import { discardCategoryImageAction, generateCategoryImageAction } from "@/server/categories/actions";
import { ImageDropzone, useImagePicker } from "../../_components/image-dropzone";

export type ImageChoice =
  | { kind: "keep" }
  | { kind: "remove" }
  | { kind: "file"; file: File; preview: string }
  | { kind: "generated"; generationId: string; preview: string };

/** Empreinte du choix : le serveur la renvoie avec l'erreur, qui disparaît dès que le choix change. */
export function imageSignature(choice: ImageChoice): string {
  if (choice.kind === "file") return `file:${choice.file.name}:${choice.file.size}:${choice.file.lastModified}`;
  if (choice.kind === "generated") return `generated:${choice.generationId}`;
  return choice.kind;
}

/** Ajoute le choix d'image aux données du formulaire (au moment de l'envoi). */
export function appendImageChoice(formData: FormData, choice: ImageChoice) {
  formData.set("imageAction", choice.kind);
  formData.set("imageSignature", imageSignature(choice));
  if (choice.kind === "file") formData.set("imageFile", choice.file);
  if (choice.kind === "generated") formData.set("imageGenerationId", choice.generationId);
}

/** Bouton « Générer avec l'IA » : disponible si l'assistant est activé ET une clé configurée. */
export type CategoryImageAi = { available: boolean };

export function CategoryImageField({
  currentKey,
  choice,
  onChange,
  error,
  disabled,
  ai,
  generationInput,
  onGeneratingChange,
}: {
  currentKey: string | null;
  choice: ImageChoice;
  onChange: (choice: ImageChoice) => void;
  error?: string;
  disabled: boolean;
  ai: CategoryImageAi;
  /** Données envoyées à l'IA, lues au moment du clic (nom et description saisis). */
  generationInput: () => { categoryId: string; name: string; description: string };
  onGeneratingChange?: (generating: boolean) => void;
}) {
  const [generating, startGenerating] = useTransition();
  const [aiError, setAiError] = useState<string | null>(null);

  const change = (next: ImageChoice) => {
    // Aperçu local du fichier choisi : adresse blob: libérée dès qu'un autre choix la remplace.
    if (choice.kind === "file") URL.revokeObjectURL(choice.preview);
    // Proposition de l'IA remplacée : supprimée sur le serveur (au mieux).
    if (choice.kind === "generated") void discardCategoryImageAction(choice.generationId).catch(() => {});
    setAiError(null);
    onChange(next);
  };
  const pickFile = (file: File) => change({ kind: "file", file, preview: URL.createObjectURL(file) });
  const picker = useImagePicker(pickFile);

  const generate = () => {
    setAiError(null);
    onGeneratingChange?.(true);
    startGenerating(async () => {
      try {
        const result = await generateCategoryImageAction(generationInput());
        if (result.ok) change({ kind: "generated", generationId: result.generationId, preview: result.previewUrl });
        else setAiError(result.message);
      } catch {
        setAiError("La génération de l'image a échoué. Réessayez, ou choisissez une image manuellement.");
      } finally {
        onGeneratingChange?.(false);
      }
    });
  };

  const busy = disabled || generating;
  const previewSrc =
    choice.kind === "file" || choice.kind === "generated" ? choice.preview : choice.kind === "keep" && currentKey ? mediaUrl(currentKey, 320) : null;
  const shownError = aiError ?? error;

  const aiButton = ai.available && (
    <Button type="button" variant="outline" size="sm" onClick={generate} disabled={busy} data-category-ai>
      {generating ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Sparkles className="size-3.5" aria-hidden />}
      {generating ? "Génération…" : previewSrc ? "Régénérer avec l'IA" : "Générer avec l'IA"}
    </Button>
  );

  return (
    <fieldset className="grid gap-2" aria-describedby="cat-image-hint" data-category-image={choice.kind}>
      <legend className="mb-2 text-sm font-medium">Image de la catégorie</legend>

      {previewSrc || generating ? (
        <div className="flex flex-wrap items-start gap-3">
          <div className="relative aspect-[4/3] w-40 shrink-0 overflow-hidden rounded-lg border bg-muted">
            {previewSrc && (
              // eslint-disable-next-line @next/next/no-img-element -- aperçu local ou vignette déjà redimensionnée
              <img src={previewSrc} alt="Aperçu de l'image de la catégorie" className="size-full object-cover" />
            )}
            {choice.kind === "generated" && !generating && (
              <span className="absolute top-1 left-1 inline-flex items-center gap-1 rounded bg-violet-600 px-1.5 text-xs font-medium text-white">
                <Sparkles className="size-3" aria-hidden />
                IA
              </span>
            )}
            {generating && (
              <span className="absolute inset-0 grid place-items-center bg-background/80 text-xs text-muted-foreground" role="status">
                <span className="grid justify-items-center gap-1">
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                  30 s à 1 min…
                </span>
              </span>
            )}
          </div>
          <div className="grid gap-1.5">
            {picker.input}
            <Button type="button" variant="outline" size="sm" onClick={picker.open} disabled={busy}>
              <RefreshCw className="size-3.5" aria-hidden />
              {previewSrc ? "Remplacer" : "Choisir une image"}
            </Button>
            {aiButton}
            {previewSrc && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => change(currentKey ? { kind: "remove" } : { kind: "keep" })}
                disabled={busy}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="size-3.5" aria-hidden />
                Retirer l&apos;image
              </Button>
            )}
            {(choice.kind === "file" || choice.kind === "generated") && currentKey && (
              <Button type="button" variant="ghost" size="sm" onClick={() => change({ kind: "keep" })} disabled={busy}>
                <Undo2 className="size-3.5" aria-hidden />
                Garder l&apos;image actuelle
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          <ImageDropzone label="Choisir une image" hint="ou la glisser ici" pending={false} disabled={busy} onFile={pickFile} className="h-28" />
          {aiButton && <div className="justify-self-start">{aiButton}</div>}
          {choice.kind === "remove" && (
            <button
              type="button"
              onClick={() => change({ kind: "keep" })}
              disabled={busy}
              className="inline-flex items-center gap-1.5 justify-self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
            >
              <Undo2 className="size-3" aria-hidden />
              Annuler le retrait de l&apos;image
            </button>
          )}
        </>
      )}

      {shownError ? (
        <p id="cat-image-error" role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {shownError}
        </p>
      ) : choice.kind === "generated" ? (
        <p id="cat-image-hint" className="text-xs font-medium text-amber-800" data-unsaved>
          Image proposée par l&apos;IA : appliquée au clic sur « Enregistrer ».
        </p>
      ) : (
        <p id="cat-image-hint" className="text-xs text-muted-foreground">
          Facultative.{" "}
          {ai.available
            ? "« Générer avec l'IA » crée une image studio dans le style commun des catégories (≈ 0,03 à 0,10 $). "
            : ""}
          Sans image, le site affiche la photo d&apos;un produit de la catégorie, sinon le pictogramme.
        </p>
      )}
    </fieldset>
  );
}
