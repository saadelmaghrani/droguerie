"use client";

// Pixels Meta (Paramètres › Publicité Meta) : interrupteur général + liste de Pixels (identifiant, libellé facultatif,
// actif / inactif), « Ajouter un pixel », retrait. Validation en direct avec les mêmes règles que le serveur
// (validatePixelList, src/lib/meta-pixel.ts).
import { CircleAlert, CircleCheck, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { activePixelIds, MAX_META_PIXELS, PIXEL_LABEL_MAX, validatePixelList, type MetaPixelEntry } from "@/lib/meta-pixel";

export function MetaPixelsField({
  enabled,
  onEnabledChange,
  pixels,
  onChange,
  error,
  disabled,
}: {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  pixels: MetaPixelEntry[];
  onChange: (pixels: MetaPixelEntry[]) => void;
  /** Erreur renvoyée par le serveur à l'enregistrement. */
  error?: string;
  disabled: boolean;
}) {
  const check = validatePixelList(pixels);
  const rowErrors = check.ok ? {} : check.rows;
  const active = activePixelIds(enabled, pixels);
  const update = (index: number, patch: Partial<MetaPixelEntry>) => onChange(pixels.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  // Ligne vide : erreur affichée seulement après un enregistrement refusé (pas pendant la saisie).
  const rowError = (index: number) => (pixels[index]!.id.trim() || error ? rowErrors[index] : undefined);

  return (
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
        <div className="grid gap-1">
          <Label htmlFor="s-metaPixelEnabled">Activer le Pixel Meta</Label>
          <p className="text-xs text-muted-foreground">
            Événements envoyés à chaque Pixel actif : pages vues, fiches produit consultées (ViewContent) et clics WhatsApp (Lead).
          </p>
        </div>
        <Switch id="s-metaPixelEnabled" checked={enabled} onCheckedChange={onEnabledChange} disabled={disabled} />
      </div>

      <fieldset className="grid gap-3" disabled={disabled}>
        <legend className="mb-1 text-sm font-medium">
          Pixels{" "}
          <span className="font-normal text-muted-foreground">
            ({pixels.length}/{MAX_META_PIXELS})
          </span>
        </legend>
        {pixels.length === 0 && (
          <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            Aucun Pixel. Cliquez sur « Ajouter un pixel » et collez son identifiant.
          </p>
        )}
        <ol className="grid gap-3" aria-label="Pixels Meta">
          {pixels.map((pixel, index) => {
            const message = rowError(index);
            const n = index + 1;
            return (
              <li key={index} data-meta-pixel={index} className="grid gap-2 rounded-lg border p-3">
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
                  <div className="grid gap-1">
                    <Label htmlFor={`s-pixel-${index}-id`} className="text-xs">
                      Identifiant du Pixel {n}
                    </Label>
                    <Input
                      id={`s-pixel-${index}-id`}
                      value={pixel.id}
                      onChange={(e) => update(index, { id: e.target.value })}
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Entrer l'identifiant ici"
                      maxLength={30}
                      className="font-mono"
                      aria-invalid={message ? true : undefined}
                      aria-describedby={message ? `s-pixel-${index}-error` : undefined}
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor={`s-pixel-${index}-label`} className="text-xs">
                      Libellé <span className="font-normal text-muted-foreground">(facultatif)</span>
                    </Label>
                    <Input
                      id={`s-pixel-${index}-label`}
                      value={pixel.label}
                      onChange={(e) => update(index, { label: e.target.value })}
                      maxLength={PIXEL_LABEL_MAX}
                      placeholder="Entrer le libellé ici"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id={`s-pixel-${index}-active`}
                    checked={pixel.active}
                    onCheckedChange={(checked) => update(index, { active: checked })}
                    aria-label={`Pixel ${n} actif`}
                  />
                  <Label htmlFor={`s-pixel-${index}-active`} className="text-sm font-normal">
                    {pixel.active ? "Actif" : "Inactif (enregistré, non chargé)"}
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange(pixels.filter((_, i) => i !== index))}
                    className="ml-auto text-destructive hover:text-destructive"
                    aria-label={`Retirer le Pixel ${n}`}
                  >
                    <Trash2 aria-hidden />
                    Retirer
                  </Button>
                </div>
                {message && (
                  <p id={`s-pixel-${index}-error`} className="flex items-start gap-1.5 text-sm text-destructive">
                    <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    {message}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange([...pixels, { id: "", label: "", active: true }])}
            disabled={pixels.length >= MAX_META_PIXELS}
          >
            <Plus aria-hidden />
            Ajouter un pixel
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Meta Business Suite → <strong>Gestionnaire d&apos;événements</strong> → votre source de données → <strong>Paramètres</strong> →
          copiez l&apos;« ID » (une suite de chiffres). Un Pixel inactif reste dans la liste sans être chargé.
        </p>
      </fieldset>

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      <p role="status" className={`flex items-center gap-1.5 text-sm ${active.length > 0 ? "text-emerald-700" : "text-muted-foreground"}`}>
        {active.length > 0 ? <CircleCheck className="size-4" aria-hidden /> : <TriangleAlert className="size-4" aria-hidden />}
        {active.length > 0
          ? `${active.length} Pixel${active.length > 1 ? "s" : ""} actif${active.length > 1 ? "s" : ""} sur le site public après l'enregistrement.`
          : enabled
            ? "Activé, mais aucun Pixel actif avec un identifiant valide : rien ne sera chargé."
            : "Désactivé : aucun script Meta n'est chargé sur le site."}
      </p>
    </div>
  );
}
