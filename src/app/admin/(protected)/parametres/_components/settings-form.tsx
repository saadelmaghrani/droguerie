"use client";

// Paramètres du magasin : une CARTE par section (Identité, Bannière…), avec description, résumé et un bouton
// d'action qui ouvre une fenêtre centrée avec ses seuls champs (SettingsRow). Toutes les fenêtres sont fermées par défaut.
// Un seul formulaire / une seule action (saveStoreSettings) : à l’enregistrement d’une fenêtre, TOUTES les
// valeurs actuelles sont envoyées (les autres modèles sont inchangés). « Annuler » ou fermer : modifications
// de la fenêtre abandonnées. Le logo et les images de la bannière (3 au plus, ordonnées) aussi : choisis, retirés ou
// déplacés en BROUILLON, ils ne sont envoyés et appliqués qu'avec « Enregistrer » (store-image-draft.ts,
// hero-images.ts ; transaction côté serveur) ; rien ne change avant.

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  CircleCheck,
  ImageIcon,
  LayoutTemplate,
  MessageCircle,
  Loader2,
  Megaphone,
  Phone,
  Search,
  Share2,
  Store,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { isHexColor, readableTextColor } from "@/lib/color";
import { HOME_SECTION_INFO, moveHomeSection, type HomeSection } from "@/lib/home-sections";
import { activePixelIds } from "@/lib/meta-pixel";
import { submitWithoutReset } from "@/lib/forms";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { OPENING_HOURS_MAX, OPENING_HOURS_MAX_LINES, validateOpeningHours } from "@/lib/opening-hours";
import { parseMapsUrl, SOCIAL_NETWORKS, type SocialNetwork } from "@/lib/external-links";
import { ADDRESS_MAX, ADDRESS_MAX_LINES, validateAddress } from "@/lib/store-address";
import { appendImageDraft, isImageDraftDirty, KEEP_IMAGE, removeDraft, type ImageDraft } from "@/lib/store-image-draft";
import { appendHeroDraft, heroDraftDirty, heroItemsFromKeys, HERO_IMAGES_MAX, moveHeroItem, type HeroDraftItem } from "@/lib/hero-images";
import { saveStoreSettings, type SettingsFormState } from "@/server/settings/actions";
import type { StoreSettingsFormValues } from "@/server/settings/service";
import { SettingsRow, SettingsDialogBody, SettingsDialogFooter } from "./settings-row";
import { MAX_REQUEST_FILES_BYTES } from "@/lib/media";
import { shrinkImage } from "../../_components/shrink-image";
import { HeroImagesField } from "./hero-images-field";
import { StoreImageField } from "./store-image-field";
import { MetaPixelsField } from "./meta-pixels-field";
import { WhatsappTemplateField } from "./whatsapp-template-field";

type Values = StoreSettingsFormValues;
type TextField = Exclude<keyof Values, "showFeatured" | "showNewArrivals" | "showCategories" | "homeSectionsOrder" | "metaPixelEnabled" | "metaPixels">;

/** Interrupteur de chaque section de l'accueil. */
const SECTION_TOGGLE: Record<HomeSection, "showCategories" | "showFeatured" | "showNewArrivals"> = {
  categories: "showCategories",
  featured: "showFeatured",
  newArrivals: "showNewArrivals",
};

const PLACEHOLDER_MARK = "[À REMPLACER]";
/** Modèles de configuration, dans l'ordre de la liste. */
type SectionId = "identite" | "banniere" | "infos" | "whatsapp" | "reseaux" | "seo" | "meta" | "accueil";
/** Champs texte de chaque modèle (badge « À remplacer » si l'un contient un texte de démonstration). */
const SECTION_FIELDS: Record<SectionId, TextField[]> = {
  identite: ["storeName", "primaryColor"],
  banniere: ["heroTitle", "heroSubtitle", "heroCtaLabel"],
  infos: ["phone", "email", "address", "mapsUrl", "openingHours"],
  whatsapp: ["whatsappMessageTemplate"],
  reseaux: ["facebook", "instagram", "tiktok"],
  seo: ["seoTitle", "seoDescription"],
  meta: [],
  accueil: [],
};

/** Modèles « avancés » masqués en mode présentation client (DEMO_CLIENT_STAGE) ; leurs valeurs restent enregistrées. */
const DEMO_HIDDEN_SECTIONS: SectionId[] = ["whatsapp", "seo", "meta"];

/** Bouton d'action de chaque carte. */
const SECTION_ACTIONS: Record<SectionId, { icon: LucideIcon; label: string }> = {
  identite: { icon: Store, label: "Modifier l'identité" },
  banniere: { icon: ImageIcon, label: "Modifier la bannière" },
  infos: { icon: Phone, label: "Modifier les informations" },
  whatsapp: { icon: MessageCircle, label: "Modifier le message" },
  reseaux: { icon: Share2, label: "Modifier les réseaux sociaux" },
  seo: { icon: Search, label: "Modifier le référencement" },
  meta: { icon: Megaphone, label: "Configurer le Pixel Meta" },
  accueil: { icon: LayoutTemplate, label: "Choisir les sections" },
};

function SectionIcon({ id }: { id: SectionId }) {
  const Icon = SECTION_ACTIONS[id].icon;
  return <Icon aria-hidden />;
}

const FIELD_LABELS: Partial<Record<TextField, string>> = {
  storeName: "Nom du magasin",
  heroTitle: "Titre de la bannière",
  heroSubtitle: "Sous-titre de la bannière",
  seoTitle: "Titre Google",
  seoDescription: "Description Google",
};

function Field({
  id,
  label,
  hint,
  error,
  count,
  children,
}: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  error?: string;
  count?: { value: number; max: number };
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {count && (
          <span className={`text-xs tabular-nums ${count.value > count.max ? "text-destructive" : "text-muted-foreground"}`}>
            {count.value}/{count.max}
          </span>
        )}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : hint ? (
        <div className="text-xs text-muted-foreground">{hint}</div>
      ) : null}
    </div>
  );
}

export function SettingsForm({
  initial,
  logoKey,
  faviconKey,
  heroImageKeys,
  aiRow,
  announcementsRow,
  demo = false,
}: {
  initial: Values;
  logoKey: string | null;
  /** Favicon enregistré (null : icône par défaut). */
  faviconKey: string | null;
  heroImageKeys: string[];
  /** Ligne « Assistant IA » (composant serveur), en tête de liste. */
  aiRow?: React.ReactNode;
  /** Ligne « Bandeau d'annonce » (composant serveur). */
  announcementsRow?: React.ReactNode;
  /** Mode présentation client : paramètres avancés masqués (Assistant IA, message WhatsApp, Google, Pixel Meta). */
  demo?: boolean;
}) {
  const [state, formAction, pending] = useActionState<SettingsFormState, FormData>(saveStoreSettings, undefined);
  const [values, setValues] = useState(initial);
  const [open, setOpen] = useState<SectionId | null>(null);
  // Brouillon du logo et des images de la bannière (rien n'est envoyé avant « Enregistrer »).
  const [logo, setLogoDraft] = useState<ImageDraft>(KEEP_IMAGE);
  const setLogo = (next: ImageDraft) => {
    if (logo.action === "replace" && logo !== next) URL.revokeObjectURL(logo.previewUrl);
    setLogoDraft(next);
  };
  const logoProps = () => ({
    kind: "logo" as const,
    savedKey: logoKey,
    draft: logo,
    onPick: (file: File) => setLogo({ action: "replace", file, previewUrl: URL.createObjectURL(file) }),
    onRemove: () => setLogo(removeDraft(logoKey)),
    onRestore: () => setLogo(KEEP_IMAGE),
    disabled: pending,
    error: errorOf("logo"),
  });
  // Favicon (icône de l'onglet) : même brouillon que le logo.
  const [favicon, setFaviconDraft] = useState<ImageDraft>(KEEP_IMAGE);
  const setFavicon = (next: ImageDraft) => {
    if (favicon.action === "replace" && favicon !== next) URL.revokeObjectURL(favicon.previewUrl);
    setFaviconDraft(next);
  };
  const faviconProps = () => ({
    kind: "favicon" as const,
    savedKey: faviconKey,
    draft: favicon,
    onPick: (file: File) => setFavicon({ action: "replace", file, previewUrl: URL.createObjectURL(file) }),
    onRemove: () => setFavicon(removeDraft(faviconKey)),
    onRestore: () => setFavicon(KEEP_IMAGE),
    disabled: pending,
    error: errorOf("favicon"),
    tabTitle: values.storeName,
  });
  const [hero, setHeroDraft] = useState<HeroDraftItem[]>(() => heroItemsFromKeys(heroImageKeys));
  const setHero = (next: HeroDraftItem[]) => {
    // Aperçus locaux des fichiers retirés du brouillon : libérés.
    for (const item of hero) if (item.kind === "new" && !next.includes(item)) URL.revokeObjectURL(item.previewUrl);
    setHeroDraft(next);
  };
  // Incrémenté quand le brouillon de la bannière est abandonné ou appliqué (Annuler, fermeture, enregistrement).
  const heroVersion = useRef(0);
  const heroSavedKey = heroImageKeys.join("|");
  const heroDirty = heroDraftDirty(hero, heroImageKeys);
  const heroProps = () => ({
    items: hero,
    dirty: heroDirty,
    onAdd: async (picked: File) => {
      if (hero.length >= HERO_IMAGES_MAX) return;
      const draftVersion = heroVersion.current;
      // Réduite à 2400 px (plus grande taille affichée) : 3 images tiennent dans un seul enregistrement.
      const file = await shrinkImage(picked, 2400);
      // Pendant la réduction : fenêtre fermée / « Annuler » / enregistrée → image ignorée (le brouillon a été abandonné).
      if (draftVersion !== heroVersion.current) return;
      const item: HeroDraftItem = { id: crypto.randomUUID(), kind: "new", file, previewUrl: URL.createObjectURL(file) };
      // Mise à jour FONCTIONNELLE : deux images choisies coup sur coup sont toutes deux gardées (limite comprise).
      setHeroDraft((current) => (current.length >= HERO_IMAGES_MAX ? current : [...current, item]));
    },
    onRemove: (index: number) => setHero(hero.filter((_, i) => i !== index)),
    onMove: (index: number, step: -1 | 1) => setHero(moveHeroItem(hero, index, step)),
    onRestore: () => {
      heroVersion.current++;
      setHero(heroItemsFromKeys(heroImageKeys));
    },
    disabled: pending,
    error: errorOf("hero"),
  });
  // Bannière enregistrée modifiée (après « Enregistrer ») : le brouillon repart de la nouvelle liste.
  const [syncedHero, setSyncedHero] = useState(heroSavedKey);
  if (heroSavedKey !== syncedHero) {
    setSyncedHero(heroSavedKey);
    setHeroDraft(heroItemsFromKeys(heroImageKeys));
  }

  // Après enregistrement, le serveur renvoie les valeurs normalisées (téléphone formaté…) :
  // on resynchronise le formulaire (ajustement pendant le rendu, sans effet).
  const initialKey = JSON.stringify(initial);
  const [syncedKey, setSyncedKey] = useState(initialKey);
  if (initialKey !== syncedKey) {
    setSyncedKey(initialKey);
    setValues(initial);
  }

  // Succès : fermeture de la fenêtre (retour aux cartes), ajustée pendant le rendu. Erreur : la fenêtre reste ouverte.
  const submissionId = state?.submissionId;
  const [handledSubmission, setHandledSubmission] = useState(submissionId);
  if (submissionId !== handledSubmission) {
    setHandledSubmission(submissionId);
    if (state?.ok) {
      setOpen(null);
      // Appliqués : les images enregistrées sont désormais celles-ci (aperçus locaux libérés).
      setLogo(KEEP_IMAGE);
      setFavicon(KEEP_IMAGE);
      setHero(heroItemsFromKeys(heroImageKeys));
    }
  }
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message);
    else toast.error(state.message);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uniquement à chaque nouvel enregistrement
  }, [submissionId]);

  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((v) => ({ ...v, [key]: value }));
  const dirty = JSON.stringify(values) !== initialKey || isImageDraftDirty(logo) || isImageDraftDirty(favicon) || heroDirty;
  // Erreur d'un enregistrement ABANDONNÉ (« Annuler », fermeture) : plus affichée à la réouverture.
  const [dismissedSubmission, setDismissedSubmission] = useState<number | undefined>(undefined);
  const failure = state && !state.ok && state.submissionId !== dismissedSubmission ? state : null;
  const errorOf = (field: keyof Values | "logo" | "favicon" | "hero") => failure?.fieldErrors[field];
  const inputProps = (field: TextField) => ({
    id: `s-${field}`,
    name: field,
    value: values[field],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(field, e.target.value),
    disabled: pending,
    "aria-invalid": errorOf(field) ? true : undefined,
    "aria-describedby": errorOf(field) ? `s-${field}-error` : undefined,
  });

  const hiddenSections = demo ? DEMO_HIDDEN_SECTIONS : [];
  const hiddenFields = hiddenSections.flatMap((id) => SECTION_FIELDS[id]);
  const placeholders = (Object.keys(FIELD_LABELS) as TextField[]).filter(
    (f) => values[f].includes(PLACEHOLDER_MARK) && !hiddenFields.includes(f),
  );
  const colorOk = isHexColor(values.primaryColor);
  const phonePreview = values.phone.trim() ? normalizePhone(values.phone) : null;
  const mapsPreview = values.mapsUrl.trim() ? parseMapsUrl(values.mapsUrl) : null;
  const addressCheck = validateAddress(values.address);

  // Résumés de la liste : TOUJOURS la configuration enregistrée (initial), pas une saisie en cours.
  const saved = initial;
  const savedPixels = activePixelIds(saved.metaPixelEnabled, saved.metaPixels);
  const shorten = (text: string, max = 60) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
  const join = (parts: (string | null | false | undefined)[], empty: string) => parts.filter(Boolean).join(" · ") || empty;
  const socials = (Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]).filter((k) => saved[k].trim());
  const summaries: Record<SectionId, React.ReactNode> = {
    identite: (
      <span className="inline-flex max-w-full items-center gap-1.5">
        <span className="truncate">{saved.storeName}</span>
        <span aria-hidden>·</span>
        {isHexColor(saved.primaryColor) && (
          <span className="size-3 shrink-0 rounded-full ring-1 ring-black/10" style={{ backgroundColor: saved.primaryColor }} aria-hidden />
        )}
        <span className="font-mono text-xs">{saved.primaryColor}</span>
        <span aria-hidden>·</span>
        <span className="shrink-0">{logoKey ? "logo" : "sans logo"}</span>
        <span aria-hidden>·</span>
        <span className="shrink-0">{faviconKey ? "favicon" : "favicon par défaut"}</span>
      </span>
    ),
    banniere: join([saved.heroTitle ? `« ${shorten(saved.heroTitle)} »` : "Sans titre", heroImageKeys.length === 0 ? "sans image" : `${heroImageKeys.length} image${heroImageKeys.length > 1 ? "s" : ""}`], ""),
    infos: join(
      [saved.phone && formatPhone(saved.phone), saved.email, saved.address.trim() && (saved.mapsUrl.trim() ? "adresse + Google Maps" : "adresse"), saved.openingHours.trim() && "horaires"],
      "Aucune information",
    ),
    whatsapp: saved.whatsappMessageTemplate.trim()
      ? `Personnalisé : « ${shorten(saved.whatsappMessageTemplate.replace(/\s+/g, " "), 70)} »`
      : "Message par défaut (nom et référence du produit + lien de la fiche)",
    reseaux: join(socials.map((k) => SOCIAL_NETWORKS[k].label), "Aucun réseau"),
    seo: saved.seoTitle ? `« ${shorten(saved.seoTitle)} »` : `Titre par défaut (« ${shorten(saved.storeName)} »)`,
    meta:
      savedPixels.length > 0
        ? `Actif · ${savedPixels.length} Pixel${savedPixels.length > 1 ? "s" : ""} : ${shorten(
            saved.metaPixels.filter((p) => savedPixels.includes(p.id)).map((p) => p.label || p.id).join(", "),
          )}`
        : saved.metaPixelEnabled
          ? "Activé, aucun Pixel actif : rien n'est chargé"
          : saved.metaPixels.length > 0
            ? `Désactivé · ${saved.metaPixels.length} Pixel${saved.metaPixels.length > 1 ? "s" : ""} enregistré${saved.metaPixels.length > 1 ? "s" : ""}`
            : "Désactivé",
    accueil: join(
      saved.homeSectionsOrder.map((id) => saved[SECTION_TOGGLE[id]] && HOME_SECTION_INFO[id].label),
      "Aucune section sous la bannière",
    ),
  };

  // Enregistrement d’une fenêtre : toutes les valeurs (celles des autres modèles sont envoyées telles quelles).
  const sendForm = submitWithoutReset(formAction, (data) => {
    appendImageDraft(data, "logo", logo);
    appendImageDraft(data, "favicon", favicon);
    if (heroDirty) appendHeroDraft(data, hero); // bannière envoyée seulement si elle change
    for (const [key, value] of Object.entries(values)) {
      // Pixels Meta : liste d'objets → JSON ; autres listes (ordre des sections) → « a,b,c ».
      data.set(
        key,
        typeof value === "boolean" ? (value ? "on" : "") : key === "metaPixels" ? JSON.stringify(value) : Array.isArray(value) ? value.join(",") : value,
      );
    }
  });
  // Fichiers trop lourds pour une seule requête (limite du serveur) : message clair, rien n'est envoyé.
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const files = [...(logo.action === "replace" ? [logo.file] : []), ...(favicon.action === "replace" ? [favicon.file] : []), ...(heroDirty ? hero.flatMap((item) => (item.kind === "new" ? [item.file] : [])) : [])];
    const bytes = files.reduce((total, file) => total + file.size, 0);
    if (bytes > MAX_REQUEST_FILES_BYTES) {
      event.preventDefault();
      toast.error(`Images trop lourdes pour un seul enregistrement (${(bytes / 1024 / 1024).toFixed(1)} Mo, maximum ${MAX_REQUEST_FILES_BYTES / 1024 / 1024} Mo). Enregistrez-les en deux fois.`);
      return;
    }
    heroVersion.current++; // une image encore en cours de réduction ne fait pas partie de cet envoi
    sendForm(event);
  };
  const changeOpen = (id: SectionId) => (next: boolean) => {
    if (next) setOpen(id);
    // Pendant l'enregistrement : Échap / × ignorés (l'enregistrement ne peut plus être annulé).
    else if (!pending) {
      setOpen(null);
      setDismissedSubmission(state?.submissionId);
      heroVersion.current++;
      setValues(initial); // fermeture / Annuler : modifications abandonnées (images comprises)
      setLogo(KEEP_IMAGE);
      setFavicon(KEEP_IMAGE);
      setHero(heroItemsFromKeys(heroImageKeys));
    }
  };

  const panel = (id: SectionId, title: string, description: string, body: React.ReactNode) =>
    hiddenSections.includes(id) ? null : (
    <SettingsRow
      icon={<SectionIcon id={id} />}
      actionLabel={SECTION_ACTIONS[id].label}
      key={id}
      id={`parametres-${id}`}
      title={title}
      description={description}
      summary={summaries[id]}
      badge={
        SECTION_FIELDS[id].some((f) => saved[f].includes(PLACEHOLDER_MARK)) ? (
          <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">À remplacer</Badge>
        ) : null
      }
      open={open === id}
      onOpenChange={changeOpen(id)}
    >
      {/* onSubmit (et non action) : pas de réinitialisation automatique des interrupteurs (voir src/lib/forms.ts). */}
      <form onSubmit={submit} className="contents" noValidate>
        <SettingsDialogBody>{body}</SettingsDialogBody>
        <SettingsDialogFooter>
          <Button type="button" variant="outline" onClick={() => changeOpen(id)(false)} disabled={pending}>
            Annuler
          </Button>
          <Button type="submit" disabled={pending || !dirty}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Enregistrer
          </Button>
        </SettingsDialogFooter>
      </form>
    </SettingsRow>
  );

  return (
    <div className="grid gap-4">
      {placeholders.length > 0 && (
        <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">Textes de démonstration à remplacer avant la mise en ligne :</p>
            <p className="mt-1">{placeholders.map((f) => FIELD_LABELS[f]).join(" · ")}</p>
          </div>
        </div>
      )}

      {/* 2 cartes par ligne sur écran large, 1 sur mobile ; cartes d'une même ligne à la même hauteur. */}
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-label="Modèles de configuration">
        {!demo && aiRow}
        {announcementsRow}
        {panel("identite", "Identité", "Nom affiché sur le site, couleur principale des boutons et liens, logo, favicon.", (
          <>
              <Field id="s-storeName" label="Nom du magasin" error={errorOf("storeName")}>
                <Input {...inputProps("storeName")} maxLength={60} />
              </Field>
              <Field
                id="s-primaryColor"
                label="Couleur principale"
                error={errorOf("primaryColor")}
                hint="Le texte des boutons passe automatiquement en blanc ou en foncé pour rester lisible."
              >
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="color"
                    aria-label="Choisir la couleur"
                    value={colorOk ? values.primaryColor : "#000000"}
                    onChange={(e) => set("primaryColor", e.target.value)}
                    disabled={pending}
                    className="h-9 w-12 cursor-pointer rounded-md border bg-background p-1"
                  />
                  <Input {...inputProps("primaryColor")} className="w-32 font-mono" maxLength={7} spellCheck={false} />
                  {colorOk && (
                    <span
                      className="inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium"
                      style={{ backgroundColor: values.primaryColor, color: readableTextColor(values.primaryColor) }}
                      aria-label="Aperçu d'un bouton du site"
                    >
                      Aperçu bouton
                    </span>
                  )}
                </div>
              </Field>
              <StoreImageField {...logoProps()} label="Logo" hint="PNG, JPEG, WebP ou SVG (8 Mo max). Fond transparent conseillé." />
              <StoreImageField
                {...faviconProps()}
                label="Favicon (icône de l'onglet)"
                hint="Image carrée, PNG ou SVG, 512 × 512 px conseillé (fond transparent). Sans favicon : icône par défaut."
              />
          </>
        ))}
        {panel("banniere", "Bannière d'accueil", "Le grand bloc en haut de la page d'accueil.", (
          <>
              <Field id="s-heroTitle" label="Titre" error={errorOf("heroTitle")} count={{ value: values.heroTitle.length, max: 80 }}>
                <Input {...inputProps("heroTitle")} maxLength={80} />
              </Field>
              <Field id="s-heroSubtitle" label="Sous-titre" error={errorOf("heroSubtitle")} count={{ value: values.heroSubtitle.length, max: 200 }}>
                <Textarea {...inputProps("heroSubtitle")} maxLength={200} rows={2} />
              </Field>
              <Field id="s-heroCtaLabel" label="Texte du bouton" error={errorOf("heroCtaLabel")} hint="Le bouton mène au catalogue. Laissez vide pour le masquer.">
                <Input {...inputProps("heroCtaLabel")} maxLength={30} placeholder="Entrer le texte du bouton ici" />
              </Field>
              <HeroImagesField {...heroProps()} />
          </>
        ))}
        {panel("infos", "Informations pratiques", "Chaque information laissée vide est automatiquement masquée sur le site.", (
          <>
              <div className="grid gap-5">
                <Field
                  id="s-phone"
                  label="Téléphone"
                  error={errorOf("phone")}
                  hint={
                    phonePreview?.ok ? (
                      <span className="inline-flex items-center gap-1.5">
                        <CircleCheck className="size-3.5 text-emerald-600" aria-hidden />
                        Sera affiché : {formatPhone(phonePreview.value)}
                      </span>
                    ) : phonePreview ? (
                      <span className="text-destructive">{phonePreview.error}</span>
                    ) : (
                      "Numéro du magasin (appel). Facultatif."
                    )
                  }
                >
                  <Input {...inputProps("phone")} type="tel" inputMode="tel" placeholder="Entrer le numéro ici" />
                </Field>
                <Field id="s-email" label="Email" error={errorOf("email")} hint="Facultatif.">
                  <Input {...inputProps("email")} type="email" inputMode="email" autoCapitalize="none" placeholder="Entrer l'adresse e-mail ici" />
                </Field>
                <Field
                  id="s-address"
                  label="Adresse du magasin"
                  error={errorOf("address")}
                  count={{ value: values.address.trim().length, max: ADDRESS_MAX }}
                  hint={
                    addressCheck ? (
                      <span className="text-destructive">{addressCheck}</span>
                    ) : (
                      `Pied de page, ${ADDRESS_MAX_LINES} lignes au plus.`
                    )
                  }
                >
                  <Textarea {...inputProps("address")} rows={2} maxLength={ADDRESS_MAX + 50} placeholder="Entrer l'adresse ici" />
                </Field>
                <Field
                  id="s-mapsUrl"
                  label="Lien Google Maps"
                  error={errorOf("mapsUrl")}
                  hint={
                    mapsPreview?.ok ? (
                      <span className="inline-flex items-center gap-1.5">
                        <CircleCheck className="size-3.5 text-emerald-600" aria-hidden />
                        {values.address.trim() ? "L'adresse du pied de page ouvrira ce lien." : "Lien valide : un lien « Voir sur Google Maps » sera affiché."}
                      </span>
                    ) : mapsPreview ? (
                      <span className="text-destructive">{mapsPreview.error}</span>
                    ) : (
                      "Facultatif. Google Maps → votre magasin → « Partager » → « Copier le lien »."
                    )
                  }
                >
                  <Input {...inputProps("mapsUrl")} type="url" inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="Entrer le lien Google Maps ici" />
                </Field>
                <Field
                  id="s-openingHours"
                  label="Horaires d'ouverture"
                  error={errorOf("openingHours")}
                  count={{ value: values.openingHours.trim().length, max: OPENING_HOURS_MAX }}
                  hint={
                    validateOpeningHours(values.openingHours) ? (
                      <span className="text-destructive">{validateOpeningHours(values.openingHours)}</span>
                    ) : (
                      `Pied de page. Une ligne par plage (${OPENING_HOURS_MAX_LINES} au plus), ex. « Samedi : 9h00 – 13h00 ».`
                    )
                  }
                >
                  <Textarea
                    {...inputProps("openingHours")}
                    rows={4}
                    maxLength={OPENING_HOURS_MAX + 50}
                    placeholder="Entrer les horaires ici"
                  />
                </Field>
              </div>
          </>
        ))}
        {panel(
          "whatsapp",
          "Message WhatsApp",
          "Texte prérempli quand un client clique sur WhatsApp depuis une fiche produit.",
          (
            <WhatsappTemplateField
              value={values.whatsappMessageTemplate}
              onChange={(v) => set("whatsappMessageTemplate", v)}
              error={errorOf("whatsappMessageTemplate")}
              disabled={pending}
              storeName={values.storeName}
            />
          ),
        )}
        {panel("reseaux", "Réseaux sociaux", "Facultatif : une icône par réseau renseigné dans le pied de page du site.", (
          <>
              <div className="grid gap-5">
                <Field id="s-facebook" label="Facebook" error={errorOf("facebook")}>
                  <Input {...inputProps("facebook")} placeholder="Entrer le lien de la page Facebook ici" autoCapitalize="none" spellCheck={false} />
                </Field>
                <Field id="s-instagram" label="Instagram" error={errorOf("instagram")}>
                  <Input {...inputProps("instagram")} placeholder="Entrer le lien du compte Instagram ici" autoCapitalize="none" spellCheck={false} />
                </Field>
                <Field id="s-tiktok" label="TikTok" error={errorOf("tiktok")}>
                  <Input {...inputProps("tiktok")} placeholder="Entrer le lien du compte TikTok ici" autoCapitalize="none" spellCheck={false} />
                </Field>
              </div>
          </>
        ))}
        {panel("seo", "Référencement Google", "Titre et description affichés dans les résultats de recherche Google.", (
          <>
              <Field id="s-seoTitle" label="Titre" error={errorOf("seoTitle")} count={{ value: values.seoTitle.length, max: 70 }}>
                <Input {...inputProps("seoTitle")} maxLength={70} />
              </Field>
              <Field id="s-seoDescription" label="Description" error={errorOf("seoDescription")} count={{ value: values.seoDescription.length, max: 160 }}>
                <Textarea {...inputProps("seoDescription")} maxLength={160} rows={2} />
              </Field>
              <div className="rounded-lg border bg-background p-4" aria-label="Aperçu dans Google">
                <p className="mb-2 text-xs text-muted-foreground">Aperçu dans Google</p>
                <p className="truncate text-lg text-[#1a0dab]">{values.seoTitle || values.storeName || "Titre de la page"}</p>
                <p className="text-xs text-[#006621]">https://votre-domaine.ma</p>
                <p className="mt-1 line-clamp-2 text-sm text-[#4d5156]">
                  {values.seoDescription || "Ajoutez une description pour donner envie de cliquer."}
                </p>
              </div>
          </>
        ))}
        {panel(
          "meta",
          "Publicité Meta (Facebook / Instagram)",
          "Le Pixel Meta mesure les visites venant de vos publicités. Il n'est chargé que sur le site public, jamais dans l'administration.",
          (
            <MetaPixelsField
              enabled={values.metaPixelEnabled}
              onEnabledChange={(c) => set("metaPixelEnabled", c)}
              pixels={values.metaPixels}
              onChange={(list) => set("metaPixels", list)}
              error={errorOf("metaPixels")}
              disabled={pending}
            />
          ),
        )}
        {panel("accueil", "Page d'accueil", "Sections affichées sous la bannière : activation et ordre d'affichage.", (
          <>
              <p className="text-xs text-muted-foreground">
                Flèches : changer l&apos;ordre. Une section vide est masquée.
              </p>
              <ol className="grid gap-2" aria-label="Sections de la page d'accueil, dans l'ordre">
                {values.homeSectionsOrder.map((id, index) => {
                  const key = SECTION_TOGGLE[id];
                  const { label, hint } = HOME_SECTION_INFO[id];
                  const last = index === values.homeSectionsOrder.length - 1;
                  return (
                    <li key={id} data-home-section={id} className="flex items-center gap-3 rounded-lg border p-3">
                      <span
                        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums"
                        aria-label={`Position ${index + 1}`}
                      >
                        {index + 1}
                      </span>
                      <div className="grid min-w-0 flex-1 gap-0.5">
                        <Label htmlFor={`s-${key}`}>{label}</Label>
                        <p className="text-xs text-muted-foreground">{hint}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => set("homeSectionsOrder", moveHomeSection(values.homeSectionsOrder, id, -1))}
                          disabled={pending || index === 0}
                          aria-label={`Monter « ${label} »`}
                          title="Monter"
                        >
                          <ArrowUp aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => set("homeSectionsOrder", moveHomeSection(values.homeSectionsOrder, id, 1))}
                          disabled={pending || last}
                          aria-label={`Descendre « ${label} »`}
                          title="Descendre"
                        >
                          <ArrowDown aria-hidden />
                        </Button>
                        <Switch id={`s-${key}`} checked={values[key]} onCheckedChange={(c) => set(key, c)} disabled={pending} className="ml-1" />
                      </div>
                    </li>
                  );
                })}
              </ol>
          </>
        ))}
      </ul>
    </div>
  );
}
