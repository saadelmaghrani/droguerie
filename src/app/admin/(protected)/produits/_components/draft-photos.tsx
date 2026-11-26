"use client";

// Photos d'un brouillon IA (page « Nouveau produit »), en deux zones :
//  1. « Photos du produit » : celles qui seront enregistrées, DANS CET ORDRE (la 1re = principale),
//     réordonnables et retirables jusqu'à « Créer le produit » (3 au maximum) ;
//  2. « Photos proposées » : les autres photos générées. Les 2 images IA sont côte à côte, avec une case
//     chacune et « Les deux » ; « Ajouter au produit » les insère dans l'ordre où elles ont été cochées.
// Rien n'est enregistré ici : la liste est appliquée après « Créer le produit » (attachDraftToProduct).
import { useState } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Plus, ShieldCheck, Sparkles, Star, TriangleAlert, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { mediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils";
import { appendToOrder, makeMainInOrder, MAX_PRODUCT_PHOTOS, moveInOrder, type DraftChoice, type DraftSlot } from "@/server/ai/draft-order";
import type { ProductDraft } from "./new-product-ai";

export type { DraftChoice };

type Candidate = { slot: DraftSlot; label: string; hint: string; key: string; ai: boolean };

/** Toutes les photos disponibles du brouillon (générations réussies uniquement). */
function candidatesOf(draft: ProductDraft): Candidate[] {
  return [
    ...draft.extras.flatMap((e) =>
      e.part.ok
        ? [{ slot: e.slot, label: e.label, hint: e.kind === "ai" ? "Redessinée par l'IA, à vérifier" : "Produit d'origine sur un décor", key: e.part.value.key, ai: e.kind === "ai" }]
        : [],
    ),
    ...(draft.studio.ok ? [{ slot: "studio" as const, label: "Fond blanc (détourage)", hint: "Produit identique, fond remplacé", key: draft.studio.value.key, ai: false }] : []),
    { slot: "original" as const, label: "Photo d'origine", hint: "Telle que vous l'avez prise", key: draft.original.key, ai: false },
  ];
}

/**
 * Choix initial : la photo fond blanc (sinon la photo d'origine) en principale, puis les montages locaux
 * (fidèles au produit). Les images IA ne sont PAS ajoutées d'office : l'admin choisit 1, 2 ou les deux.
 */
export function defaultDraftChoice(draft: ProductDraft): DraftChoice {
  const montages = draft.extras.filter((e) => e.kind === "montage" && e.part.ok).map((e) => e.slot);
  return { order: appendToOrder([draft.studio.ok ? "studio" : "original"], montages) };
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

function AiBadge({ className }: { className?: string }) {
  return (
    <Badge variant="secondary" className={cn("absolute top-1.5 left-1.5", className)}>
      <Sparkles className="size-3" aria-hidden />
      IA
    </Badge>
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
  const all = candidatesOf(draft);
  const bySlot = new Map(all.map((c) => [c.slot, c]));
  const order = choice.order.filter((slot) => bySlot.has(slot));
  const proposed = all.filter((c) => !order.includes(c.slot));
  const aiProposed = proposed.filter((c) => c.ai);
  const otherProposed = proposed.filter((c) => !c.ai);

  // Photos cochées dans « Photos proposées », dans l'ordre où elles ont été cochées.
  const [selected, setSelected] = useState<DraftSlot[]>([]);
  const picked = selected.filter((slot) => proposed.some((c) => c.slot === slot));
  const room = MAX_PRODUCT_PHOTOS - order.length;
  const setOrder = (next: DraftSlot[]) => onChange({ order: next });
  const toggle = (slot: DraftSlot, checked: boolean) =>
    setSelected(checked ? [...picked.filter((s) => s !== slot), slot] : picked.filter((s) => s !== slot));
  const bothAi = aiProposed.length === 2 && aiProposed.every((c) => picked.includes(c.slot));
  const toggleBoth = () =>
    setSelected(bothAi ? picked.filter((s) => !aiProposed.some((c) => c.slot === s)) : [...picked.filter((s) => !aiProposed.some((c) => c.slot === s)), ...aiProposed.map((c) => c.slot)]);
  const addSelected = () => {
    setOrder(appendToOrder(order, picked));
    setSelected([]);
  };
  const hasAiInOrder = order.some((slot) => bySlot.get(slot)?.ai);

  const proposedCard = (c: Candidate, large: boolean) => {
    const rank = picked.indexOf(c.slot);
    const checked = rank !== -1;
    const blocked = !checked && picked.length >= room;
    return (
      <label
        key={c.slot}
        className={cn(
          "grid content-start gap-2 rounded-lg border p-2 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
          checked ? "border-primary bg-primary/5" : "hover:bg-muted/50",
          blocked ? "cursor-not-allowed opacity-60" : "cursor-pointer",
        )}
      >
        <Thumb src={mediaUrl(c.key, 800)} alt={c.label}>
          {c.ai && <AiBadge />}
          {checked && (
            <span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-hidden>
              {rank + 1}
            </span>
          )}
        </Thumb>
        <span className="flex items-start gap-2">
          <input
            type="checkbox"
            data-slot-id={c.slot}
            checked={checked}
            disabled={disabled || blocked}
            onChange={(e) => toggle(c.slot, e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span className="grid min-w-0">
            <span className={cn("font-medium", large ? "text-sm" : "text-xs")}>{c.label}</span>
            <span className="text-xs text-muted-foreground">{c.hint}</span>
          </span>
        </span>
      </label>
    );
  };

  return (
    <div className="grid gap-6">
      {/* 1. Photos qui seront enregistrées */}
      <section aria-labelledby="draft-order-title" className="grid gap-3">
        <h3 id="draft-order-title" className="text-sm font-medium">
          Photos du produit{" "}
          <span className="font-normal text-muted-foreground">
            ({order.length}/{MAX_PRODUCT_PHOTOS})
          </span>
        </h3>
        {order.length === 0 ? (
          <p className="flex items-center gap-2 rounded-lg border-2 border-dashed p-4 text-sm text-muted-foreground">
            <ImagePlus className="size-5 shrink-0" aria-hidden />
            Aucune photo : ajoutez-en au moins une depuis les photos proposées ci-dessous.
          </p>
        ) : (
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
                    {c.ai && <AiBadge />}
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
                      disabled={disabled}
                      onClick={() => setOrder(order.filter((s) => s !== slot))}
                      aria-label={`Retirer la photo ${position}`}
                      title="Retirer (elle retourne dans les photos proposées)"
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
        )}
        {hasAiInOrder ? (
          <p className="flex items-start gap-1.5 text-xs text-amber-900">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Images redessinées par l&apos;IA : comparez la marque, le logo, les inscriptions et les couleurs avec le produit réel.
            Votre photo d&apos;origine reste disponible (« Revenir à la photo d&apos;origine » sur la fiche).
          </p>
        ) : (
          order[0] === "studio" && (
            <p className="text-xs text-muted-foreground">
              Vérifiez que le détourage n&apos;a rien coupé (bouchon, poignée, partie de même couleur que le fond). Sinon, gardez la photo d&apos;origine.
            </p>
          )
        )}
      </section>

      {/* 2. Photos proposées, à ajouter */}
      {proposed.length > 0 && (
        <section aria-labelledby="draft-proposed-title" className="grid gap-4 rounded-lg border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="draft-proposed-title" className="text-sm font-medium">Photos proposées</h3>
            <Button type="button" size="sm" onClick={addSelected} disabled={disabled || picked.length === 0}>
              <Plus aria-hidden />
              {picked.length > 1 ? `Ajouter au produit (${picked.length})` : "Ajouter au produit"}
            </Button>
          </div>

          {aiProposed.length > 0 && (
            <fieldset className="grid gap-2" disabled={disabled}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Sparkles className="size-3.5" aria-hidden />
                  Images générées par l&apos;IA
                </legend>
                {aiProposed.length === 2 && (
                  <Button type="button" variant="outline" size="sm" onClick={toggleBoth} disabled={!bothAi && room - picked.filter((s) => !aiProposed.some((c) => c.slot === s)).length < 2} aria-pressed={bothAi}>
                    {bothAi ? "Désélectionner les deux" : "Les deux"}
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">{aiProposed.map((c) => proposedCard(c, true))}</div>
            </fieldset>
          )}

          {otherProposed.length > 0 && (
            <fieldset className="grid gap-2" disabled={disabled}>
              <legend className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <ShieldCheck className="size-3.5" aria-hidden />
                Autres photos (produit d&apos;origine)
              </legend>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">{otherProposed.map((c) => proposedCard(c, false))}</div>
            </fieldset>
          )}

          <p className="text-xs text-muted-foreground" aria-live="polite">
            {room === 0
              ? `${MAX_PRODUCT_PHOTOS} photos maximum : retirez une photo du produit pour en ajouter une autre.`
              : picked.length > 0
                ? `Ajoutées dans l'ordre de sélection, après les photos du produit (${room - picked.length} place${room - picked.length > 1 ? "s" : ""} restante${room - picked.length > 1 ? "s" : ""}).`
                : `Cochez 1 ou plusieurs photos (${room} place${room > 1 ? "s" : ""} disponible${room > 1 ? "s" : ""}), puis « Ajouter au produit ».`}
          </p>
        </section>
      )}
    </div>
  );
}
