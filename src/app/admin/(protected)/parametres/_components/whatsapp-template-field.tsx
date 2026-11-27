"use client";

// Modèle du message WhatsApp : zone de texte, variables insérées d'un clic (à l'emplacement du curseur) et aperçu en
// direct sur deux produits d'exemple (avec prix affiché + référence, puis sans prix ni référence).
import { useRef, useState } from "react";
import { CircleAlert, RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_WHATSAPP_TEMPLATE,
  productWhatsappValues,
  renderWhatsappTemplate,
  unknownVariables,
  WHATSAPP_TEMPLATE_MAX,
  WHATSAPP_VARIABLES,
  type WhatsappVariable,
} from "@/lib/whatsapp-template";

const SAMPLES = [
  { label: "Avec prix et référence", product: { name: "Éponge grattoir double face x10", reference: "EP-010", price: 25, categoryName: "Entretien" } },
  { label: "Prix masqué, sans référence", product: { name: "Seau plastique 10 L", reference: null, price: null, categoryName: "Entretien" } },
];

export function WhatsappTemplateField({
  value,
  onChange,
  error,
  disabled,
  storeName,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled: boolean;
  storeName: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Erreur renvoyée par le serveur : masquée dès que l'admin modifie le message (elle concernait l'ancien texte).
  const [errorValue, setErrorValue] = useState<{ error?: string; value: string }>({ error, value });
  if (error !== errorValue.error) setErrorValue({ error, value });
  const shownError = error && value === errorValue.value ? error : undefined;
  const template = value.trim() ? value : DEFAULT_WHATSAPP_TEMPLATE;
  const unknown = unknownVariables(value);

  // Insère la variable à l'emplacement du curseur (ou à la fin), puis replace le curseur juste après.
  const insert = (name: WhatsappVariable) => {
    const el = ref.current;
    const text = `{${name}}`;
    const base = value || DEFAULT_WHATSAPP_TEMPLATE;
    const start = el && value ? el.selectionStart : base.length;
    const end = el && value ? el.selectionEnd : base.length;
    const next = (base.slice(0, start) + text + base.slice(end)).slice(0, WHATSAPP_TEMPLATE_MAX);
    onChange(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  };

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor="s-whatsappMessageTemplate">Message prérempli</Label>
          <span className="text-xs tabular-nums text-muted-foreground">
            {value.length}/{WHATSAPP_TEMPLATE_MAX}
          </span>
        </div>
        <Textarea
          ref={ref}
          id="s-whatsappMessageTemplate"
          name="whatsappMessageTemplate"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={DEFAULT_WHATSAPP_TEMPLATE}
          maxLength={WHATSAPP_TEMPLATE_MAX}
          rows={5}
          disabled={disabled}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={shownError ? "s-whatsappMessageTemplate-error" : "s-whatsappMessageTemplate-hint"}
          className="font-mono text-xs"
        />
        {shownError ? (
          <p id="s-whatsappMessageTemplate-error" className="flex items-start gap-1.5 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {shownError}
          </p>
        ) : unknown.length > 0 ? (
          <p className="flex items-start gap-1.5 text-sm text-amber-800">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Variable{unknown.length > 1 ? "s" : ""} inconnue{unknown.length > 1 ? "s" : ""} : {unknown.map((v) => `{${v}}`).join(", ")}
          </p>
        ) : (
          <p id="s-whatsappMessageTemplate-hint" className="text-xs text-muted-foreground">
            Laissé vide : message par défaut. Une ligne dont toutes les variables sont vides (ex. pas de référence) est retirée
            automatiquement.
          </p>
        )}
      </div>

      <fieldset className="grid gap-2" disabled={disabled}>
        <legend className="mb-2 text-sm font-medium">Variables (cliquer pour insérer)</legend>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(WHATSAPP_VARIABLES) as WhatsappVariable[]).map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => insert(name)}
              title={WHATSAPP_VARIABLES[name]}
              className="rounded-md border bg-muted/40 px-2 py-1 font-mono text-xs transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {`{${name}}`}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-2">
        <p className="text-sm font-medium">Aperçu</p>
        {SAMPLES.map(({ label, product }) => (
          <div key={label} className="rounded-lg border bg-[#e7ffdb] p-3 text-sm text-slate-900">
            <p className="mb-1 text-[11px] font-medium tracking-wide text-slate-500 uppercase">{label}</p>
            <p className="whitespace-pre-line break-words" data-whatsapp-preview>
              {renderWhatsappTemplate(template, productWhatsappValues(product, "https://votre-site.ma/produits/exemple", storeName))}
            </p>
          </div>
        ))}
      </div>

      {value.trim() && value !== DEFAULT_WHATSAPP_TEMPLATE && (
        <div>
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")} disabled={disabled}>
            <RotateCcw className="size-3.5" aria-hidden />
            Rétablir le message par défaut
          </Button>
        </div>
      )}
    </div>
  );
}
