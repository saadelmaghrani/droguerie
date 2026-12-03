"use client";

// Bloc « Tailles et variantes » de la fiche produit (facultatif). Les lignes sont enregistrées avec le produit
// (« Enregistrer » / « Créer le produit ») : champ caché « variants » (JSON), validé par le serveur
// (src/lib/product-variants.ts). Sans variante, le produit fonctionne exactement comme avant.
import { ArrowDown, ArrowUp, Plus, Ruler, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { parsePriceInput } from "@/lib/price";
import { DEFAULT_VARIANT_OPTION, VARIANT_LABEL_MAX, VARIANT_OPTION_MAX, VARIANTS_MAX, type VariantDraft } from "@/lib/product-variants";

/** Ligne éditée : `key` stable pour React (id enregistré, sinon identifiant local). */
export type VariantRow = VariantDraft & { key: string };

export function parseVariantRows(json: string): VariantRow[] {
  try {
    const rows = JSON.parse(json || "[]") as VariantRow[];
    return Array.isArray(rows) ? rows.filter((r) => r && typeof r === "object" && typeof r.key === "string") : [];
  } catch {
    return [];
  }
}

/** Même contenu (taille, prix, disponibilité, ordre), identifiants ignorés : sert à reprendre les ids enregistrés. */
export function sameVariantContent(a: string, b: string): boolean {
  const norm = (json: string) =>
    JSON.stringify(
      parseVariantRows(json)
        .filter((r) => (r.label ?? "").trim() || (r.price ?? "").trim())
        .map((r) => {
          const price = parsePriceInput(r.price ?? "");
          return [(r.label ?? "").replace(/\s+/g, " ").trim(), price.ok ? price.value : r.price, r.inStock !== false];
        }),
    );
  return norm(a) === norm(b);
}

export function VariantsEditor({
  option,
  rows,
  onOptionChange,
  onRowsChange,
  productPrice,
  disabled,
  error,
}: {
  option: string;
  rows: VariantRow[];
  onOptionChange: (value: string) => void;
  onRowsChange: (rows: VariantRow[]) => void;
  /** Prix du produit tel que saisi : repris par les variantes sans prix (affiché en indication). */
  productPrice: string;
  disabled: boolean;
  error?: string;
}) {
  // Valeurs absentes (ancien état du formulaire, JSON incomplet) : traitées comme vides, jamais d'erreur.
  const optionName = (option ?? "").trim() || DEFAULT_VARIANT_OPTION;
  const update = (key: string, patch: Partial<VariantDraft>) => onRowsChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (index: number, step: -1 | 1) => {
    const next = [...rows];
    [next[index], next[index + step]] = [next[index + step]!, next[index]!];
    onRowsChange(next);
  };
  const add = () => onRowsChange([...rows, { key: crypto.randomUUID(), id: null, label: "", price: "", inStock: true }]);

  if (rows.length === 0) {
    return (
      <div className="grid gap-2" data-variants-editor>
        <p className="text-sm text-muted-foreground">Facultatif : plusieurs tailles, dimensions ou contenances pour ce produit.</p>
        <div>
          <Button type="button" variant="outline" size="sm" onClick={add} disabled={disabled}>
            <Plus aria-hidden />
            Ajouter des tailles
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4" data-variants-editor>
      <div className="grid gap-2 sm:max-w-xs">
        <Label htmlFor="p-variant-option">Nom de l&apos;option</Label>
        <Input
          id="p-variant-option"
          value={option ?? ""}
          onChange={(e) => onOptionChange(e.target.value.slice(0, VARIANT_OPTION_MAX))}
          maxLength={VARIANT_OPTION_MAX}
          placeholder={`${DEFAULT_VARIANT_OPTION} (par défaut), Dimensions, Contenance…`}
          disabled={disabled}
        />
      </div>

      <ol className="grid gap-2" aria-label={`${optionName}s du produit`}>
        {rows.map((row, index) => {
          const n = index + 1;
          return (
            <li key={row.key} className="grid gap-2 rounded-lg border p-2.5 sm:grid-cols-[minmax(0,1fr)_8.5rem_auto_auto] sm:items-center" data-variant-row>
              <Input
                value={row.label ?? ""}
                onChange={(e) => update(row.key, { label: e.target.value.slice(0, VARIANT_LABEL_MAX) })}
                maxLength={VARIANT_LABEL_MAX}
                placeholder={`${optionName} (ex. 4×40 mm)`}
                aria-label={`${optionName} ${n}`}
                disabled={disabled}
              />
              <div className="flex items-center rounded-lg border border-input focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                <input
                  value={row.price ?? ""}
                  onChange={(e) => update(row.key, { price: e.target.value.slice(0, 20) })}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={(productPrice ?? "").trim() || "Prix"}
                  aria-label={`Prix de la variante ${n} (facultatif)`}
                  title="Vide : prix du produit"
                  disabled={disabled}
                  className="h-8 min-w-0 flex-1 bg-transparent px-2.5 text-sm tabular-nums outline-none disabled:opacity-50"
                />
                <span className="select-none pr-2.5 text-sm text-muted-foreground">DH</span>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={row.inStock !== false} onCheckedChange={(c) => update(row.key, { inStock: c })} disabled={disabled} aria-label={`Variante ${n} disponible`} />
                <span className={row.inStock !== false ? "" : "text-muted-foreground"}>{row.inStock !== false ? "Disponible" : "Épuisée"}</span>
              </label>
              <div className="flex items-center gap-0.5 justify-self-end">
                <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || index === 0} onClick={() => move(index, -1)} aria-label={`Monter la variante ${n}`} title="Monter">
                  <ArrowUp aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || index === rows.length - 1} onClick={() => move(index, 1)} aria-label={`Descendre la variante ${n}`} title="Descendre">
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled}
                  onClick={() => onRowsChange(rows.filter((r) => r.key !== row.key))}
                  aria-label={`Supprimer la variante ${n}`}
                  title="Supprimer"
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={add} disabled={disabled || rows.length >= VARIANTS_MAX}>
          <Plus aria-hidden />
          Ajouter une variante
        </Button>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Ruler className="size-3.5" aria-hidden />
          Prix vide : prix du produit. Une variante épuisée reste visible, sans achat en ligne.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
