"use client";

// Photos d'un brouillon IA (page « Nouveau produit ») : « Photos du produit », celles qui seront enregistrées,
// DANS CET ORDRE (la 1re = principale). Les images générées (IA, montages) y sont ajoutées directement après
// la photo fond blanc, 3 au maximum ; l'admin les réordonne ou les retire ici.
// Rien n'est enregistré ici : la liste est appliquée après « Créer le produit » (attachDraftToProduct).
import { ArrowLeft, ArrowRight, RotateCcw, Sparkles, Star, TriangleAlert, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { mediaUrl } from "@/lib/media";
import { initialDraftOrder, makeMainInOrder, MAX_PRODUCT_PHOTOS, moveInOrder, type DraftChoice, type DraftSlot } from "@/server/ai/draft-order";
import type { ProductDraft } from "./new-product-ai";

export type { DraftChoice };

type Candidate = { slot: DraftSlot; label: string; key: string; ai: boolean };

/** Toutes les photos disponibles du brouillon (générations réussies uniquement). */
function candidatesOf(draft: ProductDraft): Candidate[] {
  return [
    ...draft.extras.flatMap((e) => (e.part.ok ? [{ slot: e.slot, label: e.label, key: e.part.value.key, ai: e.kind === "ai" }] : [])),
    ...(draft.studio.ok ? [{ slot: "studio" as const, label: "Fond blanc (détourage)", key: draft.studio.value.key, ai: false }] : []),
    { slot: "original" as const, label: "Photo d'origine", key: draft.original.key, ai: false },
  ];
}

/** Choix initial : fond blanc (sinon photo d'origine) en principale, puis les images IA et les montages générés. */
export function defaultDraftChoice(draft: ProductDraft): DraftChoice {
  const generated = (kind: "ai" | "montage") => draft.extras.filter((e) => e.kind === kind && e.part.ok).map((e) => e.slot);
  return { order: initialDraftOrder(draft.studio.ok ? "studio" : "original", generated("ai"), generated("montage")) };
}

function Thumb({ src, alt, children }: { src: string; alt: string; children?: React.ReactNode }) {
  return (
    <div className="relative aspect-square overflow-hidden rounded-lg border bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element -- tailles WebP déjà générées */}
      <img src={src} alt={alt} className="absolute inset-0 size-full object-contain" />
      {children}
    </div>
  );
}

export function DraftPhotos({
  draft,
  choice,
  onChange,
  disabled,
}: {
  draft: ProductDraft;
  choice: DraftChoice;
  onChange: (choice: DraftChoice) => void;
  disabled: boolean;
}) {
  const bySlot = new Map(candidatesOf(draft).map((c) => [c.slot, c]));
  const order = choice.order.filter((slot) => bySlot.has(slot));
  const setOrder = (next: DraftSlot[]) => onChange({ order: next });
  const initial = defaultDraftChoice(draft).order;
  const removed = initial.filter((slot) => !order.includes(slot)).length;
  const hasAiInOrder = order.some((slot) => bySlot.get(slot)?.ai);

  return (
    <section aria-labelledby="draft-order-title" className="grid gap-3">
      <h3 id="draft-order-title" className="text-sm font-medium">
        Photos du produit{" "}
        <span className="font-normal text-muted-foreground">
          ({order.length}/{MAX_PRODUCT_PHOTOS})
        </span>
      </h3>
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Photos du produit, dans l'ordre">
        {order.map((slot, index) => {
          const c = bySlot.get(slot)!;
          const position = index + 1;
          return (
            <li key={slot} data-order-slot={slot} className="grid min-w-0 content-start gap-2">
              <Thumb src={mediaUrl(c.key, 800)} alt={`Photo ${position} : ${c.label}`}>
                {index === 0 && (
                  <Badge className="absolute bottom-1.5 left-1.5 gap-1">
                    <Star className="size-3" aria-hidden />
                    Principale
                  </Badge>
                )}
                {c.ai && (
                  <Badge variant="secondary" className="absolute top-1.5 left-1.5">
                    <Sparkles className="size-3" aria-hidden />
                    IA
                  </Badge>
                )}
              </Thumb>
              <span className="truncate text-xs text-muted-foreground" title={c.label}>{c.label}</span>
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || index === 0} onClick={() => setOrder(moveInOrder(order, slot, -1))} aria-label={`Avancer la photo ${position}`} title="Avancer">
                  <ArrowLeft aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || index === order.length - 1} onClick={() => setOrder(moveInOrder(order, slot, 1))} aria-label={`Reculer la photo ${position}`} title="Reculer">
                  <ArrowRight aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  // La photo principale est obligatoire : la dernière photo ne peut pas être retirée.
                  disabled={disabled || order.length === 1}
                  onClick={() => setOrder(order.filter((s) => s !== slot))}
                  aria-label={`Retirer la photo ${position}`}
                  title={order.length === 1 ? "Photo principale obligatoire" : "Retirer (elle ne sera pas enregistrée)"}
                  className="ml-auto text-destructive hover:text-destructive"
                >
                  <X aria-hidden />
                </Button>
              </div>
              {index > 0 && (
                <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setOrder(makeMainInOrder(order, slot))} className="h-auto justify-start py-1.5 text-left whitespace-normal">
                  <Star aria-hidden />
                  Définir comme principale
                </Button>
              )}
            </li>
          );
        })}
      </ol>
      {hasAiInOrder ? (
        <p className="flex items-start gap-1.5 text-xs text-amber-900">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Images redessinées par l&apos;IA : comparez la marque, le logo, les inscriptions et les couleurs avec le produit réel.
          Retirez-les (×) si elles ne conviennent pas.
        </p>
      ) : (
        order[0] === "studio" && (
          <p className="text-xs text-muted-foreground">
            Vérifiez que le détourage n&apos;a rien coupé (bouchon, poignée, partie de même couleur que le fond). Sinon, votre photo d&apos;origine reste disponible après la création (« Revenir à la photo d&apos;origine »).
          </p>
        )
      )}
      {removed > 0 && (
        <div>
          <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => setOrder(initial)}>
            <RotateCcw aria-hidden />
            Rétablir les photos générées ({removed} retirée{removed > 1 ? "s" : ""})
          </Button>
        </div>
      )}
    </section>
  );
}
