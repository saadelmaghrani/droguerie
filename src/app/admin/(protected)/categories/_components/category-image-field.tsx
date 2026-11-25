"use client";

// Image personnalisée d'une catégorie : fichier (clic, glisser-déposer, Ctrl+V) ou adresse collée.
// Rien n'est envoyé avant « Enregistrer » : le choix est gardé ici puis joint au formulaire
// (le serveur télécharge l'adresse, vérifie et convertit l'image).
// Sans image, le site affiche la photo d'un produit de la catégorie, sinon le pictogramme.
import { useState } from "react";
import { CircleAlert, ImageOff, Link2, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mediaUrl } from "@/lib/media";
import { checkImageFile, ImageDropzone, useImagePicker } from "../../_components/image-dropzone";
import { toast } from "sonner";

export type ImageChoice =
  | { kind: "keep" }
  | { kind: "remove" }
  | { kind: "file"; file: File; preview: string }
  | { kind: "url"; url: string };

/** Empreinte du choix : le serveur la renvoie avec l'erreur, qui disparaît dès que le choix change. */
export function imageSignature(choice: ImageChoice): string {
  switch (choice.kind) {
    case "file":
      return `file:${choice.file.name}:${choice.file.size}:${choice.file.lastModified}`;
    case "url":
      return `url:${choice.url.slice(0, 250)}`;
    default:
      return choice.kind;
  }
}

/** Ajoute le choix d'image aux données du formulaire (au moment de l'envoi). */
export function appendImageChoice(formData: FormData, choice: ImageChoice) {
  formData.set("imageAction", choice.kind);
  formData.set("imageSignature", imageSignature(choice));
  if (choice.kind === "file") formData.set("imageFile", choice.file);
  if (choice.kind === "url") formData.set("imageUrl", choice.url);
}

function isImageAddress(value: string) {
  return /^https?:\/\/\S+$/i.test(value) || /^data:image\//i.test(value);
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
  const [urlDraft, setUrlDraft] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);
  // Aperçu local du fichier choisi : adresse blob: libérée dès qu'un autre choix la remplace.
  const change = (next: ImageChoice) => {
    if (choice.kind === "file") URL.revokeObjectURL(choice.preview);
    setPreviewFailed(false);
    onChange(next);
  };
  const pickFile = (file: File) => change({ kind: "file", file, preview: URL.createObjectURL(file) });
  const picker = useImagePicker(pickFile);

  const previewSrc =
    choice.kind === "file" ? choice.preview : choice.kind === "url" ? choice.url : choice.kind === "keep" && currentKey ? mediaUrl(currentKey, 320) : null;
  const isNew = choice.kind === "file" || choice.kind === "url";

  function applyUrl() {
    const value = urlDraft.trim();
    if (!value) return;
    if (!isImageAddress(value)) {
      toast.error("Adresse invalide : elle doit commencer par https://");
      return;
    }
    change({ kind: "url", url: value });
    setUrlDraft("");
  }

  return (
    <fieldset className="grid gap-2" aria-describedby="cat-image-hint">
      <legend className="mb-2 text-sm font-medium">Image de la catégorie</legend>

      {previewSrc ? (
        <div className="flex flex-wrap items-start gap-3">
          <div className="relative aspect-[4/3] w-40 shrink-0 overflow-hidden rounded-lg border bg-muted">
            {previewFailed && choice.kind === "url" ? (
              <div className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-[11px] text-muted-foreground">
                <ImageOff className="size-5" aria-hidden />
                Aperçu indisponible
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- aperçu local ou adresse externe
              <img
                src={previewSrc}
                alt="Aperçu de l'image de la catégorie"
                className="size-full object-cover"
                referrerPolicy="no-referrer"
                onError={() => setPreviewFailed(true)}
              />
            )}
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
            {isNew && currentKey && (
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

      <div className="grid gap-1.5">
        <Label htmlFor="cat-image-url" className="text-xs font-normal text-muted-foreground">
          Ou collez l&apos;adresse d&apos;une image (ou l&apos;image elle-même)
        </Label>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="cat-image-url"
              type="url"
              inputMode="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              onKeyDown={(e) => {
                // Entrée : utilise l'adresse au lieu d'envoyer tout le formulaire.
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyUrl();
                }
              }}
              onPaste={(e) => {
                // Image copiée (capture d'écran, « Copier l'image ») : utilisée directement comme fichier.
                const pasted = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
                if (!pasted) return;
                e.preventDefault();
                const problem = checkImageFile(pasted);
                if (problem) toast.error(problem);
                else pickFile(pasted);
              }}
              placeholder="https://…"
              spellCheck={false}
              autoCapitalize="none"
              disabled={disabled}
              className="pl-8"
            />
          </div>
          <Button type="button" variant="outline" onClick={applyUrl} disabled={disabled || !urlDraft.trim()}>
            Utiliser
          </Button>
        </div>
      </div>

      {error ? (
        <p id="cat-image-error" role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : (
        <p id="cat-image-hint" className="text-xs text-muted-foreground">
          {choice.kind === "url"
            ? "L'image sera téléchargée et enregistrée sur le site à l'enregistrement."
            : "Facultative. Sans image, le site affiche la photo d'un produit de la catégorie."}
        </p>
      )}
    </fieldset>
  );
}
