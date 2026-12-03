"use client";

// Choix de la variante sur la fiche produit : pastilles cliquables (« 4×40 mm », « 5×50 mm »…). La variante choisie
// met à jour le prix, la disponibilité, le lien WhatsApp (variante dans le message prérempli) et « Acheter »
// (page « Commander » avec ?taille=…), y compris dans la barre fixe mobile. Liens calculés par le serveur.
// Par défaut : la 1re variante disponible (sans JavaScript, la page fonctionne avec celle-ci).
import { useState } from "react";
import { DEFAULT_VARIANT_OPTION } from "@/lib/product-variants";
import { MobileActionBar, PurchasePanel, type PurchaseOption } from "./product-purchase";

export function VariantPurchase({
  optionLabel,
  options,
  initialId,
  directOrderEnabled,
  preview,
}: {
  optionLabel: string | null;
  options: PurchaseOption[];
  initialId: string | null;
  directOrderEnabled: boolean;
  preview: boolean;
}) {
  const [selectedId, setSelectedId] = useState(initialId);
  const selected = options.find((o) => o.id === selectedId) ?? options[0]!;
  const name = optionLabel?.trim() || DEFAULT_VARIANT_OPTION;
  return (
    <>
      <PurchasePanel option={selected} directOrderEnabled={directOrderEnabled} preview={preview}>
        <div className="grid gap-2 pb-1">
          <p className="text-sm font-medium text-slate-900">
            {name} : <span className="font-normal text-slate-600">{selected.label}</span>
          </p>
          <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-2" data-variant-picker>
            {options.map((o) => {
              const active = o.id === selected.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelectedId(o.id)}
                  title={o.inStock ? undefined : "Épuisé"}
                  className={`min-h-10 rounded-full border px-4 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] ${
                    active
                      ? "border-[var(--brand)] bg-white text-slate-900 ring-1 ring-[var(--brand)]"
                      : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
                  } ${o.inStock ? "" : "text-slate-400 line-through decoration-slate-400"}`}
                >
                  {o.label}
                  {!o.inStock && <span className="sr-only"> (épuisé)</span>}
                </button>
              );
            })}
          </div>
        </div>
      </PurchasePanel>
      {!preview && <MobileActionBar option={selected} directOrderEnabled={directOrderEnabled} />}
    </>
  );
}
