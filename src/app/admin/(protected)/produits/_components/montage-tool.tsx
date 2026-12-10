"use client";

// Section « Photos » de la fiche produit : montages GRATUITS avec le produit d'origine (studio dégradé, table en
// bois clair). Le produit de la photo choisie est détouré sur le serveur et posé, pixels d'origine, sur un décor
// dessiné par le code : aucune image redessinée, aucune IA générative, aucun coût (src/server/products/montage.ts).
// Les montages obtenus rejoignent les photos du formulaire comme une photo ajoutée à la main : aperçu en grand,
// rotation en attente, téléchargement ; enregistrés avec le produit (création) ou tout de suite (modification,
// comme « Ajouter une photo »). Utilisé par pending-images.tsx, draft-photos.tsx et product-images.tsx.
// Affichage : un bouton compact sous les photos ; les réglages (photo de départ, décors) s'ouvrent dans une fenêtre,
// sans occuper de place sur la page. Fenêtre refermée après la création (les montages apparaissent dans les photos).
import { useState, useTransition } from "react";
import { Check, Layers, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { QuarterTurn } from "@/lib/image-rotation";
import { MONTAGE_LABELS, MONTAGE_STYLES, montageFileName, montagesToCreate, type MontageStyle } from "@/lib/montages";
import { createProductMontages } from "@/server/products/image-actions";
import { rotationStyle } from "./photo-preview";

/** Photo du formulaire utilisable comme source (rotation en attente comprise : le montage part de ce qui est affiché). */
export type MontageSource = { id: string; label: string; thumb: string; rotation: QuarterTurn; load: () => Promise<Blob> };
export type CreatedMontage = { style: MontageStyle; label: string; file: File };

/** Image d'une photo déjà en ligne (/media/…), pour l'envoyer comme source. */
export const loadUrl = (url: string) => async () => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.blob();
};

function base64ToFile(base64: string, name: string): File {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new File([bytes], name, { type: "image/webp" });
}

export function MontageTool({
  sources,
  room,
  productName,
  disabled,
  onCreated,
}: {
  sources: MontageSource[];
  /** Emplacements photo encore libres (3 photos au maximum par produit). */
  room: number;
  productName: string;
  disabled: boolean;
  onCreated: (montages: CreatedMontage[]) => void | Promise<void>;
}) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [styles, setStyles] = useState<MontageStyle[]>([...MONTAGE_STYLES]);
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  // Photo retirée entre-temps : retour à la 1re (photo principale).
  const source = sources.find((s) => s.id === chosenId) ?? sources[0];
  const planned = montagesToCreate(styles, room);
  const toggle = (style: MontageStyle) => setStyles((current) => (current.includes(style) ? current.filter((s) => s !== style) : [...current, style]));

  function create() {
    if (!source || planned.length === 0) return;
    startTransition(async () => {
      try {
        const data = new FormData();
        const blob = await source.load();
        data.set("file", new File([blob], "source", { type: blob.type || "image/webp" }));
        if (source.rotation) data.set("rotation", String(source.rotation));
        for (const style of planned) data.append("styles", style);
        data.set("name", productName);
        const result = await createProductMontages(data);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        await onCreated(result.montages.map((m) => ({ style: m.style, label: `Montage : ${m.label.toLowerCase()}`, file: base64ToFile(m.base64, montageFileName(m.style)) })));
        setOpen(false);
      } catch {
        toast.error("Montage impossible. Vérifiez la connexion et réessayez.");
      }
    });
  }

  return (
    <div data-montage-tool>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        disabled={disabled || sources.length === 0}
        title={sources.length === 0 ? "Ajoutez d'abord une photo du produit." : undefined}
        aria-haspopup="dialog"
      >
        <Layers aria-hidden />
        Créer un montage
        <Badge variant="secondary" className="ml-0.5">Gratuit</Badge>
      </Button>
      {/* Pendant la création : Échap / × ignorés (le montage en cours serait perdu). */}
      <Dialog open={open} onOpenChange={(next) => !isPending && setOpen(next)}>
        <DialogContent className="gap-4 sm:max-w-md" data-montage-dialog>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Layers className="size-4 text-muted-foreground" aria-hidden />
              Montages avec le produit d&apos;origine
              <Badge variant="secondary">Gratuit</Badge>
            </DialogTitle>
            <DialogDescription>
              Produit détouré et posé sur un décor, <strong>identique au pixel près</strong>. Les montages s&apos;ajoutent aux
              photos du produit.
            </DialogDescription>
          </DialogHeader>

          {sources.length === 0 ? (
            <p className="text-xs text-muted-foreground">Ajoutez d&apos;abord une photo du produit.</p>
          ) : (
            <fieldset className="grid gap-3" disabled={disabled || isPending}>
              <div className="grid gap-1.5">
                <span className="text-xs font-medium">Photo de départ</span>
                <div role="radiogroup" aria-label="Photo de départ du montage" className="flex flex-wrap gap-2">
                  {sources.map((s, index) => {
                    const selected = s.id === source?.id;
                    return (
                      <label
                        key={s.id}
                        title={s.label}
                        className={`relative size-14 cursor-pointer overflow-hidden rounded-md border-2 bg-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${selected ? "border-primary" : "border-transparent ring-1 ring-border"}`}
                      >
                        <input type="radio" name="montage-source" checked={selected} onChange={() => setChosenId(s.id)} className="sr-only" aria-label={`Photo ${index + 1} : ${s.label}`} />
                        {/* eslint-disable-next-line @next/next/no-img-element -- vignette (blob: ou /media) */}
                        <img src={s.thumb} alt="" className="absolute inset-0 size-full object-contain" style={rotationStyle(s.rotation)} />
                        <span className="absolute bottom-0 left-0 rounded-tr bg-background/90 px-1 text-[10px] font-medium">{index + 1}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-1.5">
                <span className="text-xs font-medium">Décors</span>
                <div className="flex flex-wrap gap-1.5">
                  {MONTAGE_STYLES.map((style) => {
                    const checked = styles.includes(style);
                    return (
                      <label
                        key={style}
                        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${checked ? "border-primary bg-primary/5 font-medium" : "bg-background"}`}
                      >
                        <input type="checkbox" name="montage-styles" value={style} checked={checked} onChange={() => toggle(style)} className="sr-only" />
                        {checked && <Check className="size-3.5" aria-hidden />}
                        {MONTAGE_LABELS[style]}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" size="sm" onClick={create} disabled={planned.length === 0}>
                  {isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Layers aria-hidden />}
                  {isPending ? "Montage en cours…" : planned.length === 1 ? "Créer le montage" : `Créer ${planned.length || "les"} montages`}
                </Button>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {room === 0
                    ? "Les 3 emplacements photo sont pris : retirez une photo pour ajouter un montage."
                    : styles.length === 0
                      ? "Choisissez au moins un décor."
                      : styles.length > room
                        ? `Plus qu'un emplacement libre : seul « ${MONTAGE_LABELS[planned[0]!].toLowerCase()} » sera créé.`
                        : isPending
                          ? "Détourage en cours, quelques secondes…"
                          : null}
                </p>
              </div>
            </fieldset>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
