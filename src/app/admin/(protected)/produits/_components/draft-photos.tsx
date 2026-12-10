"use client";

// Photos d'un brouillon IA (page « Nouveau produit ») : « Photos du produit », celles qui seront enregistrées,
// DANS CET ORDRE (la 1re = principale), 3 au maximum.
//  - Par défaut : uniquement l'image (ou les images) générée(s) par l'IA ; sans image IA réussie, le fond blanc
//    (sinon la photo d'origine). Montages « produit d'origine » : outil sous les photos (montage-tool.tsx).
//  - L'admin peut ajouter ses propres photos (emplacement « Ajouter une photo »), réordonner, définir la
//    principale et retirer chaque photo.
//  - Par photo : rotation 90° EN ATTENTE (aperçu immédiat), aperçu en grand, téléchargement.
// Rien n'est enregistré ici : après « Créer le produit », product-form.tsx rattache les photos générées
// (attachDraftToProduct, qui applique alors les rotations ; emplacements des photos manuelles réservés), envoie les
// fichiers ajoutés à la main (avec leur rotation), puis compacte.
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, Maximize2, RotateCcw, RotateCw, Info, Sparkles, Star, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { nextRotation, type QuarterTurn } from "@/lib/image-rotation";
import { mediaUrl, productImageFileName } from "@/lib/media";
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
import { loadUrl, MontageTool } from "./montage-tool";
import { pendingFromMontages, type PendingImage } from "./pending-images";
import { downloadImage, localFileExtension, PhotoPreviewDialog, rotationStyle } from "./photo-preview";

/**
 * Choix de l'admin : `order` contient des emplacements générés (« ai-0 », « studio »…) et des identifiants de
 * photos ajoutées à la main (`uploads`), dans l'ordre d'affichage.
 */
export type DraftSelection = {
  order: string[];
  uploads: PendingImage[];
  /** Rotations en attente des photos GÉNÉRÉES (par emplacement) ; celles ajoutées à la main portent la leur. */
  rotations: Record<string, QuarterTurn>;
};

/** `full` : version la plus grande (aperçu en grand, téléchargement). */
/** `hybrid` : emballage d'origine (non redessiné) + échantillon du contenu généré par l'IA (contents-sample.ts). */
type Photo = { id: string; label: string; src: string; full: string; ai: boolean; hybrid?: boolean; generated: boolean; file?: File };

/** Photos générées disponibles (générations réussies uniquement). */
function generatedPhotos(draft: ProductDraft): Map<string, Photo> {
  const photos: Photo[] = [
    ...draft.extras.flatMap((e) =>
      e.part.ok
        ? [{ id: e.slot, label: e.label, src: mediaUrl(e.part.value.key, 800), full: mediaUrl(e.part.value.key, "orig"), ai: true, hybrid: e.part.value.composite === "contents", generated: true }]
        : [],
    ),
    ...(draft.studio?.ok
      ? [{ id: "studio", label: "Fond blanc (détourage)", src: mediaUrl(draft.studio.value.key, 800), full: mediaUrl(draft.studio.value.key, "orig"), ai: false, generated: true }]
      : []),
    { id: "original", label: "Photo d'origine", src: mediaUrl(draft.original.key, 800), full: mediaUrl(draft.original.key, "orig"), ai: false, generated: true },
  ];
  return new Map(photos.map((p) => [p.id, p]));
}

/** Choix initial : uniquement les images IA générées (sinon fond blanc, sinon photo d'origine). */
export function defaultDraftSelection(draft: ProductDraft): DraftSelection {
  const ai = draft.extras.filter((e) => e.part.ok).map((e) => e.slot);
  // « Aucune » photo IA (pas de fond blanc) : la photo d'origine, telle quelle, est la photo principale.
  return { order: initialDraftOrder(draft.studio?.ok ? "studio" : "original", ai), uploads: [], rotations: {} };
}

/**
 * Pour le serveur : emplacements générés tels quels (avec leur rotation en attente), photos manuelles remplacées
 * par « upload » (fichiers envoyés ensuite, avec leur rotation).
 */
export function draftChoiceOf(selection: DraftSelection): { choice: DraftChoice; files: { file: File; rotation: QuarterTurn; montage?: boolean }[] } {
  const uploads = new Map(selection.uploads.map((u) => [u.id, u]));
  const rotations: NonNullable<DraftChoice["rotations"]> = {};
  for (const id of selection.order) {
    const rotation = selection.rotations[id];
    if (!uploads.has(id) && rotation) rotations[id as DraftSlot] = rotation;
  }
  return {
    choice: { order: selection.order.map((id) => (uploads.has(id) ? UPLOAD_ITEM : (id as DraftSlot))), rotations },
    files: selection.order.flatMap((id) => {
      const upload = uploads.get(id);
      return upload ? [{ file: upload.file, rotation: upload.rotation, montage: upload.montage }] : [];
    }),
  };
}

export function DraftPhotos({
  draft,
  selection,
  onChange,
  disabled,
  productSlug,
  productName,
}: {
  draft: ProductDraft;
  selection: DraftSelection;
  /** Setter d'état React : accepte aussi une fonction (montage terminé pendant une autre modification). */
  onChange: (selection: DraftSelection | ((current: DraftSelection) => DraftSelection)) => void;
  disabled: boolean;
  /** Slug en cours de saisie : nom des fichiers téléchargés. */
  productSlug: string;
  /** Nom en cours de saisie : un seul exemplaire gardé dans les montages, sauf lot / pack. */
  productName: string;
}) {
  const [previewId, setPreviewId] = useState<string | null>(null);
  const generated = generatedPhotos(draft);
  const photos = new Map<string, Photo>([
    ...generated,
    ...selection.uploads.map((u): [string, Photo] => [
      u.id,
      { id: u.id, label: u.label ?? u.file.name, src: u.previewUrl, full: u.previewUrl, ai: false, generated: false, file: u.file },
    ]),
  ]);
  const uploadById = new Map(selection.uploads.map((u) => [u.id, u]));
  const rotationOf = (id: string): QuarterTurn => uploadById.get(id)?.rotation ?? selection.rotations[id] ?? 0;
  const rotate = (id: string, direction: "left" | "right") => {
    const next = nextRotation(rotationOf(id), direction);
    if (uploadById.has(id)) onChange({ ...selection, uploads: selection.uploads.map((u) => (u.id === id ? { ...u, rotation: next } : u)) });
    else onChange({ ...selection, rotations: { ...selection.rotations, [id]: next } });
  };
  const fileNameOf = (photo: Photo, index: number) =>
    productImageFileName(productSlug, index, photo.file ? localFileExtension(photo.file, rotationOf(photo.id)) : "webp");
  const order = selection.order.filter((id) => photos.has(id));
  const setOrder = (next: string[]) => onChange({ ...selection, order: next });
  const initial = defaultDraftSelection(draft).order;
  const missing = initial.filter((id) => !order.includes(id));
  const room = MAX_PRODUCT_PHOTOS - order.length;
  const hasAiInOrder = order.some((id) => photos.get(id)?.ai);
  // Seules des photos hybrides (emballage d'origine + contenu généré) : rien n'a été redessiné sur l'emballage.
  const onlyHybridAi = hasAiInOrder && order.every((id) => !photos.get(id)?.ai || photos.get(id)?.hybrid);

  // Libère les aperçus locaux (blob:) en quittant la page.
  const latest = useRef(selection);
  useEffect(() => {
    latest.current = selection;
  }, [selection]);
  useEffect(() => {
    // Page de nouveau affichée (« Précédent ») ou composant remonté : aperçus recréés depuis les fichiers.
    const current = latest.current;
    if (current.uploads.length) onChange({ ...current, uploads: current.uploads.map((u) => ({ ...u, previewUrl: URL.createObjectURL(u.file) })) });
    return () => latest.current.uploads.forEach((u) => URL.revokeObjectURL(u.previewUrl));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- à l'affichage et au masquage seulement
  }, []);

  const addFile = (file: File) => {
    if (room <= 0) return;
    const upload = { id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file), rotation: 0 as const };
    onChange({ ...selection, order: [...order, upload.id], uploads: [...selection.uploads, upload] });
  };
  const remove = (id: string) => {
    const upload = selection.uploads.find((u) => u.id === id);
    if (upload) URL.revokeObjectURL(upload.previewUrl);
    onChange({ ...selection, order: order.filter((i) => i !== id), uploads: selection.uploads.filter((u) => u.id !== id) });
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
                {/* Clic sur la photo : aperçu en grand (vérifier les détails, le texte). */}
                <button
                  type="button"
                  onClick={() => setPreviewId(id)}
                  className="absolute inset-0 z-0 cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  aria-label={`Agrandir la photo ${position}`}
                />
                {/* eslint-disable-next-line @next/next/no-img-element -- WebP déjà générés ou aperçu local (blob:) */}
                <img
                  src={photo.src}
                  alt={`Photo ${position} : ${photo.label}`}
                  className="pointer-events-none absolute inset-0 size-full object-contain"
                  style={rotationStyle(rotationOf(id))}
                />
                {rotationOf(id) !== 0 && (
                  <Badge variant="outline" className="pointer-events-none absolute top-1.5 right-1.5 bg-background/90" title="Appliquée à la création du produit">
                    <RotateCw className="size-3" aria-hidden />
                    {rotationOf(id)}°
                  </Badge>
                )}
                {index === 0 && (
                  <Badge className="pointer-events-none absolute bottom-1.5 left-1.5 gap-1">
                    <Star className="size-3" aria-hidden />
                    Principale
                  </Badge>
                )}
                {photo.ai && (
                  <Badge variant="secondary" className="pointer-events-none absolute top-1.5 left-1.5">
                    <Sparkles className="size-3" aria-hidden />
                    IA
                  </Badge>
                )}
              </div>
              <span className="truncate text-xs text-muted-foreground" title={photo.label}>{photo.label}</span>
              {/* 2 rangées fixes : ordre + orientation | aperçu, téléchargement, retrait. */}
              <div className="grid gap-0.5" role="toolbar" aria-label={`Actions de la photo ${position}`}>
                <div className="flex items-center gap-0.5">
                  <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || index === 0} onClick={() => setOrder(moveInOrder(order, id, -1))} aria-label={`Avancer la photo ${position}`} title="Avancer">
                    <ArrowLeft aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || index === order.length - 1} onClick={() => setOrder(moveInOrder(order, id, 1))} aria-label={`Reculer la photo ${position}`} title="Reculer">
                    <ArrowRight aria-hidden />
                  </Button>
                  <span className="mx-1 h-4 w-px bg-border" aria-hidden />
                  <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} onClick={() => rotate(id, "left")} aria-label={`Pivoter la photo ${position} de 90° vers la gauche`} title="Pivoter à gauche (90°)">
                    <RotateCcw aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} onClick={() => rotate(id, "right")} aria-label={`Pivoter la photo ${position} de 90° vers la droite`} title="Pivoter à droite (90°)">
                    <RotateCw aria-hidden />
                  </Button>
                </div>
                <div className="flex items-center gap-0.5">
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPreviewId(id)} aria-label={`Agrandir la photo ${position}`} title="Voir en grand">
                    <Maximize2 aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => downloadImage(photo.full, rotationOf(id), fileNameOf(photo, index))}
                    aria-label={`Télécharger la photo ${position} (${fileNameOf(photo, index)})`}
                    title="Télécharger"
                  >
                    <Download aria-hidden />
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
      <MontageTool
        sources={order.map((id) => {
          const photo = photos.get(id)!;
          return { id, label: photo.label, thumb: photo.src, rotation: rotationOf(id), load: photo.file ? async () => photo.file! : loadUrl(photo.full) };
        })}
        room={room}
        productName={productName}
        disabled={disabled}
        onCreated={(montages) =>
          onChange((current) => {
            const added = pendingFromMontages(montages).slice(0, Math.max(0, MAX_PRODUCT_PHOTOS - current.order.length));
            return { ...current, order: [...current.order, ...added.map((u) => u.id)], uploads: [...current.uploads, ...added] };
          })
        }
      />
      {hasAiInOrder ? (
        // Information (pas une erreur) : style neutre.
        <p className="flex items-start gap-1.5 rounded-md bg-muted/50 px-2.5 py-2 text-xs text-muted-foreground" data-ai-notice>
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {onlyHybridAi
            ? "Emballage d'origine (votre photo, non redessinée) ; seul le contenu posé devant est généré par l'IA : vérifiez qu'il correspond au produit réel."
            : "Image redessinée par l'IA : comparez la marque, le logo, les inscriptions et les couleurs avec le produit réel."}{" "}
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
        Jusqu&apos;à {MAX_PRODUCT_PHOTOS} photos ; la 1re est la principale. Vos photos sont enregistrées telles quelles. Rotations
        appliquées à la création du produit.
      </p>
      <PhotoPreviewDialog
        photo={(() => {
          const index = previewId ? order.indexOf(previewId) : -1;
          const photo = index >= 0 ? photos.get(previewId!) : undefined;
          if (!photo) return null;
          const rotation = rotationOf(photo.id);
          return {
            src: photo.full,
            rotation,
            title: `${index === 0 ? "Photo principale" : `Photo ${index + 1}`} — ${photo.label}`,
            description: rotation
              ? `Rotation de ${rotation}° en attente : appliquée à la création du produit.`
              : photo.hybrid
                ? "Emballage d'origine (non redessiné) ; contenu généré par l'IA : vérifiez qu'il correspond au produit."
                : photo.ai
                ? "Image redessinée par l'IA : vérifiez la marque, le logo, les inscriptions et les couleurs."
                : "Pas encore enregistrée : rattachée au produit à sa création.",
            alt: `Photo ${index + 1} : ${photo.label}`,
            fileName: fileNameOf(photo, index),
          };
        })()}
        onClose={() => setPreviewId(null)}
      />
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
