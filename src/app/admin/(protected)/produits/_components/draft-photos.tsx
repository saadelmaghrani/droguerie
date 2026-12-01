"use client";

// Photos d'un brouillon IA (page « Nouveau produit ») : « Photos du produit », celles qui seront enregistrées,
// DANS CET ORDRE (la 1re = principale), 3 au maximum.
//  - Par défaut : uniquement l'image (ou les images) générée(s) par l'IA ; sans image IA réussie, le fond blanc
//    (sinon la photo d'origine) puis les montages.
//  - L'admin peut ajouter ses propres photos (emplacement « Ajouter une photo »), réordonner, définir la
//    principale et retirer chaque photo.
// Rien n'est enregistré ici : après « Créer le produit », product-form.tsx rattache les photos générées
// (attachDraftToProduct, emplacements des photos manuelles réservés), envoie les fichiers, puis compacte.
import { useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, RotateCcw, Sparkles, Star, TriangleAlert, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { mediaUrl } from "@/lib/media";
import {
  appendToOrder,
  initialDraftOrder,
  makeMainInOrder,
  MAX_PRODUCT_PHOTOS,
  moveInOrder,
  UPLOAD_ITEM,
  type DraftChoice,
  type DraftSlot,
} from "@/server/ai/draft-order";
import { ImageDropzone } from "../../_components/image-dropzone";
import type { ProductDraft } from "./new-product-ai";
import type { PendingImage } from "./pending-images";

/**
 * Choix de l'admin : `order` contient des emplacements générés (« ai-0 », « studio »…) et des identifiants de
 * photos ajoutées à la main (`uploads`), dans l'ordre d'affichage.
 */
export type DraftSelection = { order: string[]; uploads: PendingImage[] };

type Photo = { id: string; label: string; src: string; ai: boolean; generated: boolean };

/** Photos générées disponibles (générations réussies uniquement). */
function generatedPhotos(draft: ProductDraft): Map<string, Photo> {
  const photos: Photo[] = [
    ...draft.extras.flatMap((e) => (e.part.ok ? [{ id: e.slot, label: e.label, src: mediaUrl(e.part.value.key, 800), ai: e.kind === "ai", generated: true }] : [])),
    ...(draft.studio.ok ? [{ id: "studio", label: "Fond blanc (détourage)", src: mediaUrl(draft.studio.value.key, 800), ai: false, generated: true }] : []),
    { id: "original", label: "Photo d'origine", src: mediaUrl(draft.original.key, 800), ai: false, generated: true },
  ];
  return new Map(photos.map((p) => [p.id, p]));
}

/** Choix initial : uniquement les images IA générées (sinon fond blanc + montages). */
export function defaultDraftSelection(draft: ProductDraft): DraftSelection {
  const generated = (kind: "ai" | "montage") => draft.extras.filter((e) => e.kind === kind && e.part.ok).map((e) => e.slot);
  return { order: initialDraftOrder(draft.studio.ok ? "studio" : "original", generated("ai"), generated("montage")), uploads: [] };
}

/** Pour le serveur : emplacements générés tels quels, photos manuelles remplacées par « upload ». */
export function draftChoiceOf(selection: DraftSelection): { choice: DraftChoice; files: File[] } {
  const uploads = new Map(selection.uploads.map((u) => [u.id, u]));
  return {
    choice: { order: selection.order.map((id) => (uploads.has(id) ? UPLOAD_ITEM : (id as DraftSlot))) },
    files: selection.order.flatMap((id) => (uploads.has(id) ? [uploads.get(id)!.file] : [])),
  };
}

export function DraftPhotos({
  draft,
  selection,
  onChange,
  disabled,
}: {
  draft: ProductDraft;
  selection: DraftSelection;
  onChange: (selection: DraftSelection) => void;
  disabled: boolean;
}) {
  const generated = generatedPhotos(draft);
  const photos = new Map<string, Photo>([
    ...generated,
    ...selection.uploads.map((u): [string, Photo] => [u.id, { id: u.id, label: u.file.name, src: u.previewUrl, ai: false, generated: false }]),
  ]);
  const order = selection.order.filter((id) => photos.has(id));
  const setOrder = (next: string[]) => onChange({ ...selection, order: next });
  const initial = defaultDraftSelection(draft).order;
  const missing = initial.filter((id) => !order.includes(id));
  const room = MAX_PRODUCT_PHOTOS - order.length;
  const hasAiInOrder = order.some((id) => photos.get(id)?.ai);

  // Libère les aperçus locaux (blob:) en quittant la page.
  const latest = useRef(selection.uploads);
  useEffect(() => {
    latest.current = selection.uploads;
  }, [selection.uploads]);
  useEffect(() => () => latest.current.forEach((u) => URL.revokeObjectURL(u.previewUrl)), []);

  const addFile = (file: File) => {
    if (room <= 0) return;
    const upload = { id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file), rotation: 0 as const };
    onChange({ order: [...order, upload.id], uploads: [...selection.uploads, upload] });
  };
  const remove = (id: string) => {
    const upload = selection.uploads.find((u) => u.id === id);
    if (upload) URL.revokeObjectURL(upload.previewUrl);
    onChange({ order: order.filter((i) => i !== id), uploads: selection.uploads.filter((u) => u.id !== id) });
  };

  return (
    <section aria-labelledby="draft-order-title" className="grid gap-3">
      <h3 id="draft-order-title" className="text-sm font-medium">
        Photos du produit{" "}
        <span className="font-normal text-muted-foreground">
          ({order.length}/{MAX_PRODUCT_PHOTOS})
        </span>
      </h3>
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Photos du produit, dans l'ordre">
        {order.map((id, index) => {
          const photo = photos.get(id)!;
          const position = index + 1;
          return (
            <li key={id} data-order-slot={photo.generated ? id : "upload"} className="grid min-w-0 content-start gap-2">
              <div className="relative aspect-square overflow-hidden rounded-lg border bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element -- WebP déjà générés ou aperçu local (blob:) */}
                <img src={photo.src} alt={`Photo ${position} : ${photo.label}`} className="absolute inset-0 size-full object-contain" />
                {index === 0 && (
                  <Badge className="absolute bottom-1.5 left-1.5 gap-1">
                    <Star className="size-3" aria-hidden />
                    Principale
                  </Badge>
                )}
                {photo.ai && (
                  <Badge variant="secondary" className="absolute top-1.5 left-1.5">
                    <Sparkles className="size-3" aria-hidden />
                    IA
                  </Badge>
                )}
              </div>
              <span className="truncate text-xs text-muted-foreground" title={photo.label}>{photo.label}</span>
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || index === 0} onClick={() => setOrder(moveInOrder(order, id, -1))} aria-label={`Avancer la photo ${position}`} title="Avancer">
                  <ArrowLeft aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || index === order.length - 1} onClick={() => setOrder(moveInOrder(order, id, 1))} aria-label={`Reculer la photo ${position}`} title="Reculer">
                  <ArrowRight aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  // La photo principale est obligatoire : la dernière photo ne peut pas être retirée.
                  disabled={disabled || order.length === 1}
                  onClick={() => remove(id)}
                  aria-label={`Retirer la photo ${position}`}
                  title={order.length === 1 ? "Photo principale obligatoire" : "Retirer (elle ne sera pas enregistrée)"}
                  className="ml-auto text-destructive hover:text-destructive"
                >
                  <X aria-hidden />
                </Button>
              </div>
              {index > 0 && (
                <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setOrder(makeMainInOrder(order, id))} className="h-auto justify-start py-1.5 text-left whitespace-normal">
                  <Star aria-hidden />
                  Définir comme principale
                </Button>
              )}
            </li>
          );
        })}
        {room > 0 && (
          <li>
            <ImageDropzone
              label="Ajouter une photo"
              hint="Glissez-déposez ou cliquez · JPEG, PNG, WebP · 8 Mo max"
              pending={false}
              disabled={disabled}
              onFile={addFile}
              className="aspect-square w-full"
            />
          </li>
        )}
      </ol>
      {hasAiInOrder ? (
        <p className="flex items-start gap-1.5 text-xs text-amber-900">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Image redessinée par l&apos;IA : comparez la marque, le logo, les inscriptions et les couleurs avec le produit réel.
          Votre photo d&apos;origine reste disponible après la création (« Revenir à la photo d&apos;origine »).
        </p>
      ) : (
        order[0] === "studio" && (
          <p className="text-xs text-muted-foreground">
            Vérifiez que le détourage n&apos;a rien coupé (bouchon, poignée, partie de même couleur que le fond). Sinon, votre photo
            d&apos;origine reste disponible après la création (« Revenir à la photo d&apos;origine »).
          </p>
        )
      )}
      <p className="text-xs text-muted-foreground">
        Jusqu&apos;à {MAX_PRODUCT_PHOTOS} photos. Les photos que vous ajoutez sont enregistrées telles quelles ; la première est la photo
        principale.
      </p>
      {missing.length > 0 && room > 0 && (
        <div>
          <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => setOrder(appendToOrder(order, missing))}>
            <RotateCcw aria-hidden />
            Remettre {missing.length > 1 ? "les photos générées retirées" : "la photo générée retirée"}
          </Button>
        </div>
      )}
    </section>
  );
}
