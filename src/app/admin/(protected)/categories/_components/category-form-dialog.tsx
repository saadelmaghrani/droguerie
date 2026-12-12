"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { CircleAlert, Loader2, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORY_ICON_KEYS, CATEGORY_ICONS, CategoryIcon, isCustomIconKey, suggestCategoryIcon, type IconKey } from "@/lib/category-icons";
import { CUSTOM_ICON_LABEL_MAX, sanitizeSvgIcon, SVG_ICON_MAX_BYTES } from "@/lib/svg-icon";
import { submitWithoutReset } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { isValidSlug, slugify } from "@/lib/slug";
import { addCustomIcon, removeCustomIcon, saveCategory, type CategoryFormState } from "@/server/categories/actions";
import type { CustomIconRow } from "@/server/categories/custom-icons";
import type { CategoryRow, WhatsappOption } from "@/server/categories/service";
import { appendImageChoice, CategoryImageField, imageSignature, type ImageChoice } from "./category-image-field";

const DEFAULT_WHATSAPP = "default";
const DESCRIPTION_MAX = 500;

export function CategoryFormDialog({
  open,
  category,
  whatsappOptions,
  customIcons,
  aiAvailable,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  category: CategoryRow | null;
  whatsappOptions: WhatsappOption[];
  customIcons: CustomIconRow[];
  /** « Générer avec l'IA » proposé (assistant activé + clé configurée). */
  aiAvailable: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (message: string) => void;
}) {
  // Pendant l'enregistrement : Échap / × / clic à côté ignorés (l'enregistrement ne peut plus être annulé).
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => (next || !saving) && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{category ? "Modifier la catégorie" : "Nouvelle catégorie"}</DialogTitle>
          <DialogDescription>Les catégories organisent le catalogue sur le site.</DialogDescription>
        </DialogHeader>
        {open && (
          <CategoryForm
            key={category?.id ?? "new"}
            category={category}
            whatsappOptions={whatsappOptions}
            customIcons={customIcons}
            aiAvailable={aiAvailable}
            onSaved={(message) => {
              setSaving(false);
              onSaved(message);
            }}
            onPendingChange={setSaving}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm text-destructive">
      <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      {message}
    </p>
  );
}

function CategoryForm({
  category,
  whatsappOptions,
  customIcons,
  aiAvailable,
  onSaved,
  onPendingChange,
  onCancel,
}: {
  category: CategoryRow | null;
  whatsappOptions: WhatsappOption[];
  customIcons: CustomIconRow[];
  aiAvailable: boolean;
  onPendingChange: (pending: boolean) => void;
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<CategoryFormState, FormData>(saveCategory, undefined);
  const [name, setName] = useState(category?.name ?? "");
  const [slug, setSlug] = useState(category?.slug ?? "");
  // Création : l'adresse suit le nom tant que l'admin ne l'a pas modifiée lui-même.
  const [slugEdited, setSlugEdited] = useState(Boolean(category));
  const [description, setDescription] = useState(category?.description ?? "");
  const [whatsappId, setWhatsappId] = useState(category?.whatsappNumberId ?? DEFAULT_WHATSAPP);
  const [isActive, setIsActive] = useState(category?.isActive ?? true);
  // "" = pictogramme suggéré automatiquement d'après le nom.
  const [icon, setIcon] = useState<string>(category?.icon ?? "");
  const [image, setImage] = useState<ImageChoice>({ kind: "keep" });
  // Génération IA en cours : « Enregistrer » attend l'image (sinon elle serait perdue).
  const [generatingImage, setGeneratingImage] = useState(false);
  useEffect(() => onPendingChange(pending), [pending, onPendingChange]);
  // Fenêtre fermée (Annuler, enregistrée) : l'aperçu local du fichier choisi est libéré.
  const latestImage = useRef(image);
  useEffect(() => {
    latestImage.current = image;
  }, [image]);
  useEffect(
    () => () => {
      if (latestImage.current.kind === "file") URL.revokeObjectURL(latestImage.current.preview);
    },
    [],
  );

  const successId = state?.ok ? state.submissionId : null;
  useEffect(() => {
    if (successId !== null && state?.ok) onSaved(state.message);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uniquement à chaque nouveau succès
  }, [successId]);

  const failure = state && !state.ok ? state : null;
  // Une erreur serveur disparaît dès que l'admin modifie le champ concerné.
  const errorFor = (field: "name" | "slug" | "description" | "whatsappNumberId" | "image" | "icon", current: string) =>
    failure?.fieldErrors[field] && failure.values[field] === current ? failure.fieldErrors[field] : undefined;
  const nameError = errorFor("name", name);
  const slugError = errorFor("slug", slug) ?? (slug && !isValidSlug(slug) ? "Minuscules, chiffres et tirets uniquement." : undefined);
  const descriptionError = errorFor("description", description);
  const whatsappError = errorFor("whatsappNumberId", whatsappId);
  const imageError = errorFor("image", imageSignature(image));
  const iconError = errorFor("icon", icon);
  const generalError = failure && Object.keys(failure.fieldErrors).length === 0 ? failure.message : undefined;

  const defaultNumber = whatsappOptions.find((o) => o.isDefault);
  const selected = whatsappOptions.find((o) => o.id === whatsappId);
  const slugChangedOnExisting = category && slug !== category.slug;
  const hidesProducts = category && !isActive && category.isActive && category.productCount > 0;

  return (
    // onSubmit (et non action) : évite la réinitialisation automatique qui annulait
    // l'interrupteur « Visible » et la liste WhatsApp après une erreur (voir src/lib/forms.ts).
    <form onSubmit={submitWithoutReset(formAction, (data) => appendImageChoice(data, image))} className="grid gap-5" noValidate>
      <input type="hidden" name="id" value={category?.id ?? ""} />
      <input type="hidden" name="whatsappNumberId" value={whatsappId} />
      <input type="hidden" name="isActive" value={isActive ? "on" : ""} />
      <input type="hidden" name="icon" value={icon} />

      <div className="grid gap-2">
        <Label htmlFor="cat-name">Nom</Label>
        <Input
          id="cat-name"
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugEdited) setSlug(slugify(e.target.value));
          }}
          placeholder="Entrer le nom ici"
          maxLength={60}
          autoFocus
          disabled={pending}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "cat-name-error" : undefined}
        />
        <FieldError id="cat-name-error" message={nameError} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="cat-slug">Adresse de la page</Label>
        <div className="flex items-center rounded-lg border border-input focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 has-aria-invalid:border-destructive">
          <span className="select-none pl-2.5 text-sm text-muted-foreground">/categories/</span>
          <input
            id="cat-slug"
            name="slug"
            value={slug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
            }}
            onBlur={() => setSlug((s) => slugify(s))}
            maxLength={80}
            spellCheck={false}
            autoCapitalize="none"
            disabled={pending}
            aria-invalid={slugError ? true : undefined}
            aria-describedby="cat-slug-hint"
            className="h-8 min-w-0 flex-1 bg-transparent pr-2.5 text-sm outline-none disabled:opacity-50"
          />
        </div>
        <div id="cat-slug-hint">
          {slugError ? (
            <FieldError id="cat-slug-error" message={slugError} />
          ) : slugChangedOnExisting ? (
            <p className="flex items-start gap-1.5 text-sm text-amber-700">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Changer l&apos;adresse casse les liens déjà partagés et le référencement de l&apos;ancienne page.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Générée à partir du nom. Modifiable si besoin.</p>
          )}
        </div>
      </div>

      <div className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <Label htmlFor="cat-description">Description</Label>
          <span className="text-xs tabular-nums text-muted-foreground">
            {description.length}/{DESCRIPTION_MAX}
          </span>
        </div>
        <Textarea
          id="cat-description"
          name="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={DESCRIPTION_MAX}
          rows={3}
          placeholder="Facultatif — affichée sur la page de la catégorie."
          disabled={pending}
          aria-invalid={descriptionError ? true : undefined}
        />
        <FieldError id="cat-description-error" message={descriptionError} />
      </div>

      <CategoryImageField
        currentKey={category?.imageKey ?? null}
        choice={image}
        onChange={setImage}
        error={imageError}
        disabled={pending}
        ai={{ available: aiAvailable }}
        generationInput={() => ({ categoryId: category?.id ?? "", name, description })}
        onGeneratingChange={setGeneratingImage}
      />

      <IconPicker value={icon} onChange={setIcon} name={name} disabled={pending} customIcons={customIcons} error={iconError} />

      <div className="grid gap-2">
        <Label htmlFor="cat-whatsapp">Numéro WhatsApp</Label>
        <Select value={whatsappId} onValueChange={setWhatsappId} disabled={pending}>
          <SelectTrigger id="cat-whatsapp" className="w-full" aria-invalid={whatsappError ? true : undefined}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DEFAULT_WHATSAPP}>
              Numéro par défaut{defaultNumber ? ` (${defaultNumber.label})` : ""}
            </SelectItem>
            {whatsappOptions.length > 0 && <SelectSeparator />}
            {whatsappOptions.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                {option.label} · {formatPhone(option.phone)}
                {!option.isActive && " (inactif)"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {whatsappError ? (
          <FieldError id="cat-whatsapp-error" message={whatsappError} />
        ) : selected && !selected.isActive ? (
          <p className="flex items-start gap-1.5 text-sm text-amber-700">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Ce numéro est inactif : le numéro par défaut sera utilisé tant qu&apos;il n&apos;est pas réactivé.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Les boutons WhatsApp des produits de cette catégorie mèneront à ce numéro.
          </p>
        )}
      </div>

      <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
        <div className="grid gap-1">
          <Label htmlFor="cat-active">Visible sur le site</Label>
          <p className="text-xs text-muted-foreground">
            Une catégorie masquée disparaît du site, ainsi que tous ses produits.
          </p>
          {hidesProducts && (
            <p className="flex items-start gap-1.5 text-sm text-amber-700">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Ses {category.productCount} produit{category.productCount > 1 ? "s" : ""} ne seront plus visibles.
            </p>
          )}
        </div>
        <Switch id="cat-active" checked={isActive} onCheckedChange={setIsActive} disabled={pending} />
      </div>

      {generalError && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {generalError}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Annuler
        </Button>
        <Button type="submit" disabled={pending || generatingImage}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {category ? "Enregistrer" : "Créer la catégorie"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Choix du pictogramme : « Automatique » (suggéré d'après le nom), un pictogramme intégré, ou un pictogramme
 * AJOUTÉ par l'admin (« + Ajouter » : nom + fichier SVG, nettoyé par le serveur). Un pictogramme ajouté peut être
 * supprimé : les catégories qui l'utilisaient reviennent sur « Automatique ».
 */
function IconPicker({
  value,
  onChange,
  name,
  disabled,
  customIcons,
  error,
}: {
  value: string;
  onChange: (icon: string) => void;
  name: string;
  disabled: boolean;
  customIcons: CustomIconRow[];
  error?: string;
}) {
  const suggested = suggestCategoryIcon(name);
  const [adding, setAdding] = useState(false);
  // Pictogramme tout juste ajouté : affiché avant même le rafraîchissement de la liste par le serveur.
  const [justAdded, setJustAdded] = useState<CustomIconRow | null>(null);
  const icons = justAdded && !customIcons.some((i) => i.key === justAdded.key) ? [...customIcons, justAdded] : customIcons;
  const selectedCustom = isCustomIconKey(value) ? icons.find((i) => i.key === value) : undefined;

  const option = (key: string, label: string, icon: IconKey) => (
    <label
      key={key || "auto"}
      title={label}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-1 rounded-lg border p-2 text-center text-[11px] leading-tight transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        value === key ? "border-primary bg-primary/5 text-foreground" : "text-muted-foreground hover:bg-muted/50",
      )}
    >
      <input type="radio" name="cat-icon" value={key} checked={value === key} onChange={() => onChange(key)} disabled={disabled} className="sr-only" />
      <CategoryIcon icon={icon} className="size-6 text-foreground" />
      <span className="line-clamp-2">{label}</span>
    </label>
  );
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Pictogramme</legend>
      <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto rounded-lg border p-1.5 sm:grid-cols-6" data-icon-grid>
        {option("", "Automatique", suggested)}
        {CATEGORY_ICON_KEYS.map((key) => option(key, CATEGORY_ICONS[key].label, key))}
        {icons.map((i) => option(i.key, i.label, i.key))}
        <button
          type="button"
          onClick={() => setAdding(true)}
          disabled={disabled || adding}
          className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed p-2 text-center text-[11px] leading-tight font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        >
          <Plus className="size-6" aria-hidden strokeWidth={1.75} />
          Ajouter
        </button>
      </div>
      {adding && (
        <AddIconPanel
          disabled={disabled}
          onCancel={() => setAdding(false)}
          onAdded={(icon) => {
            setJustAdded(icon);
            onChange(icon.key);
            setAdding(false);
          }}
        />
      )}
      {selectedCustom && !adding && (
        <DeleteIconLine
          icon={selectedCustom}
          disabled={disabled}
          onDeleted={() => {
            if (justAdded?.key === selectedCustom.key) setJustAdded(null);
            onChange("");
          }}
        />
      )}
      {error && (
        <p className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Affiché dans le menu du site. « Automatique » choisit d&apos;après le nom (ici : {CATEGORY_ICONS[suggested].label.toLowerCase()}).
      </p>
    </fieldset>
  );
}

/** Ajout d'un pictogramme : nom + fichier SVG (aperçu local dans la couleur du texte, comme dans la grille). */
function AddIconPanel({ disabled, onCancel, onAdded }: { disabled: boolean; onCancel: () => void; onAdded: (icon: CustomIconRow) => void }) {
  const [label, setLabel] = useState("");
  // Nom pré-rempli d'après le fichier (remplacé si l'admin choisit un autre fichier) ou saisi (conservé).
  const [labelTyped, setLabelTyped] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function choose(next: File | undefined) {
    setError(null);
    if (!next) return;
    if (next.size > SVG_ICON_MAX_BYTES) {
      setError(`Fichier trop lourd (${Math.ceil(next.size / 1024)} Ko) : ${SVG_ICON_MAX_BYTES / 1024} Ko maximum.`);
      return;
    }
    if (!/\.svg$/i.test(next.name) && next.type !== "image/svg+xml") {
      setError("Format non accepté : choisissez un fichier SVG.");
      return;
    }
    // Aperçu = le SVG NETTOYÉ (même conversion monochrome que le serveur), pas le fichier brut : sinon une icône à
    // fond plein (SVGRepo…) s'afficherait en disque noir. Fichier refusé : message tout de suite.
    const clean = sanitizeSvgIcon(await next.text(), next.size);
    if (!clean.ok) {
      setError(clean.error);
      return;
    }
    setFile(next);
    setPreview(URL.createObjectURL(new Blob([clean.svg], { type: "image/svg+xml" })));
    if (!labelTyped || !label.trim()) setLabel(next.name.replace(/\.svg$/i, "").replace(/[-_]+/g, " ").trim().slice(0, CUSTOM_ICON_LABEL_MAX));
  }

  function submit() {
    if (!file) {
      setError("Choisissez un fichier SVG.");
      return;
    }
    const data = new FormData();
    data.set("file", file);
    data.set("label", label);
    startTransition(async () => {
      try {
        const result = await addCustomIcon(data);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        toast.success(result.message);
        onAdded(result.icon);
      } catch {
        setError("Envoi impossible. Vérifiez la connexion et réessayez.");
      }
    });
  }

  const mask = preview ? `url(${preview}) center / contain no-repeat` : undefined;
  return (
    <div className="grid gap-3 rounded-lg border bg-muted/30 p-3" data-add-icon>
      <p className="text-sm font-medium">Nouveau pictogramme</p>
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || pending}
          className="flex size-16 shrink-0 items-center justify-center rounded-lg border border-dashed bg-background text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label={file ? `Changer le fichier (${file.name})` : "Choisir un fichier SVG"}
        >
          {mask ? (
            <span className="size-8 bg-foreground" style={{ mask, WebkitMask: mask }} aria-hidden data-icon-preview />
          ) : (
            <Plus className="size-6" aria-hidden strokeWidth={1.75} />
          )}
        </button>
        <input ref={inputRef} type="file" accept=".svg,image/svg+xml" className="sr-only" tabIndex={-1} onChange={(e) => void choose(e.target.files?.[0])} />
        <div className="grid min-w-0 flex-1 gap-1.5">
          <Label htmlFor="cat-icon-label">Nom</Label>
          <Input
            id="cat-icon-label"
            value={label}
            onChange={(e) => {
              setLabel(e.target.value.slice(0, CUSTOM_ICON_LABEL_MAX));
              setLabelTyped(true);
            }}
            maxLength={CUSTOM_ICON_LABEL_MAX}
            placeholder="Entrer le nom ici"
            disabled={disabled || pending}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault(); // n'envoie pas le formulaire de la catégorie
                submit();
              }
            }}
          />
          <p className="text-xs text-muted-foreground">SVG, {SVG_ICON_MAX_BYTES / 1024} Ko max · dessin simple, affiché dans la couleur du site.</p>
        </div>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={submit} disabled={disabled || pending || !file}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          Ajouter le pictogramme
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
          Annuler
        </Button>
      </div>
    </div>
  );
}

/** Pictogramme ajouté sélectionné : suppression (confirmation, avec le nombre de catégories concernées). */
function DeleteIconLine({ icon, disabled, onDeleted }: { icon: CustomIconRow; disabled: boolean; onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const usage = icon.usageCount;
  const remove = () =>
    startTransition(async () => {
      try {
        const result = await removeCustomIcon(icon.id);
        if (result.ok) {
          toast.success(result.message);
          onDeleted();
        } else toast.error(result.message);
      } catch {
        toast.error("Suppression impossible. Vérifiez la connexion et réessayez.");
      } finally {
        setConfirming(false);
      }
    });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground" data-delete-icon>
      {confirming ? (
        <>
          <span className="text-foreground">
            Supprimer « {icon.label} » ?
            {usage > 0 ? ` ${usage} catégorie${usage > 1 ? "s reviendront" : " reviendra"} au pictogramme automatique.` : ""}
          </span>
          <Button type="button" size="sm" variant="destructive" onClick={remove} disabled={disabled || pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            Supprimer
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={pending}>
            Annuler
          </Button>
        </>
      ) : (
        <>
          <span>
            Pictogramme ajouté « {icon.label} »{usage > 0 ? ` · utilisé par ${usage} catégorie${usage > 1 ? "s" : ""}` : " · non utilisé"}
          </span>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-destructive hover:text-destructive" onClick={() => setConfirming(true)} disabled={disabled}>
            <Trash2 aria-hidden />
            Supprimer ce pictogramme
          </Button>
        </>
      )}
    </div>
  );
}
