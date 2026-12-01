"use client";

// Page « Nouveau produit » : 1 à 4 photos du MÊME produit + UN bouton « Générer avec l'IA ».
// La 1re photo est traitée (fond blanc, montages, images IA) ; les autres (dos, étiquette, détail) sont des
// références : lues par l'IA pour le texte et les détails, réduites dans le navigateur, jamais publiées.
// Le serveur prépare en une fois : photo principale fond blanc (produit intact), photos supplémentaires,
// nom + description + catégorie. Rien n'est enregistré avant « Créer le produit » (voir draft-photos.tsx).
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { CircleAlert, CircleCheck, Loader2, RotateCcw, Sparkles, Star, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  aiUploadSizeError,
  DEFAULT_SCENE_BACKGROUND,
  EXTRA_COUNTS,
  estimateGenerationUsd,
  formatUsd,
  MAX_AI_PHOTOS,
  TYPICAL_COST_USD,
  type ExtraCount,
  type ExtraKind,
  type SceneBackground,
} from "@/lib/ai-costs";
import { discardProductDraftAction, generateProductDraftAction } from "@/server/ai/actions";
import { NOTES_MAX_LENGTH as NOTES_MAX } from "@/server/ai/product-text-prompt";
import type { DraftPart, DraftResult } from "@/server/ai/draft-service";
import { ACCEPTED_FORMATS_LABEL } from "@/lib/media";
import { ImageDropzone } from "../../_components/image-dropzone";

export type ProductDraft = Extract<DraftResult, { ok: true }>;

type ChosenPhoto = { id: string; file: File; url: string };

/**
 * Photo de RÉFÉRENCE réduite dans le navigateur (1536 px max, JPEG sur fond blanc) : envoi léger, l'IA n'a pas besoin
 * de plus. Orientation de l'appareil photo respectée. Si le navigateur ne sait pas la lire (ex. HEIC), le fichier
 * d'origine est envoyé tel quel (le serveur l'accepte ou explique pourquoi).
 */
async function shrinkReference(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1536 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

const STEPS = ["Photo principale fond blanc (produit intact)", "2 montages (studio, table) avec le produit d'origine", "Nom et description"];

export function NewProductAi({
  configured,
  draft,
  hints,
  disabled,
  onGenerating,
  onGenerated,
  onReset,
}: {
  configured: boolean;
  draft: ProductDraft | null;
  hints: { name: string; categoryId: string };
  disabled: boolean;
  onGenerating: (busy: boolean) => void;
  onGenerated: (draft: ProductDraft) => void;
  onReset: () => void;
}) {
  // Photos du même produit : la 1re est la photo principale (traitée), les suivantes des références.
  const [photos, setPhotos] = useState<ChosenPhoto[]>([]);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Photos supplémentaires : 2 montages gratuits par défaut ; les mises en scène IA (payantes) sont un choix explicite.
  const [extraCount, setExtraCount] = useState<ExtraCount>(2);
  const [extraKind, setExtraKind] = useState<ExtraKind>("montage");
  const [sceneBackground, setSceneBackground] = useState<SceneBackground>(DEFAULT_SCENE_BACKGROUND);
  const [notes, setNotes] = useState("");
  const aiScenes = extraKind === "ai" && extraCount > 0;
  const photoCount = Math.max(photos.length, 1);
  const cost = estimateGenerationUsd({ extraCount, extraKind, openAiConfigured: configured, photoCount });
  const scenePhotoCost = TYPICAL_COST_USD.aiScene + (photoCount - 1) * TYPICAL_COST_USD.aiScenePerExtraPhoto;

  // Aperçus locaux (blob:) libérés en quittant la page.
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const addPhoto = (file: File) =>
    setPhotos((current) => (current.length >= MAX_AI_PHOTOS ? current : [...current, { id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }]));
  const removePhoto = (photo: ChosenPhoto) => {
    URL.revokeObjectURL(photo.url);
    setPhotos((current) => current.filter((p) => p.id !== photo.id));
  };
  const makeMain = (photo: ChosenPhoto) => setPhotos((current) => [photo, ...current.filter((p) => p.id !== photo.id)]);

  function generate() {
    const [main, ...references] = photos;
    if (!main) return;
    setError(null);
    onGenerating(true);
    const data = new FormData();
    data.set("file", main.file);
    data.set("name", hints.name);
    data.set("categoryId", hints.categoryId);
    data.set("extraCount", String(extraCount));
    data.set("extraKind", extraKind);
    data.set("sceneBackground", sceneBackground);
    data.set("notes", notes);
    startTransition(async () => {
      try {
        const shrunk = await Promise.all(references.map((r) => shrinkReference(r.file)));
        // Trop lourd pour être envoyé (référence non réduite, ex. HEIC) : explication claire, rien n'est envoyé.
        const sizeError = aiUploadSizeError([main.file.size, ...shrunk.map((f) => f.size)]);
        if (sizeError) {
          setError(sizeError);
          return;
        }
        for (const ref of shrunk) data.append("references", ref);
        const result = await generateProductDraftAction(data);
        if (result.ok) {
          onGenerated(result);
          const failures = [result.studio, result.text, ...result.extras.map((e) => e.part)].filter((p) => !p.ok).length;
          if (failures === 0) toast.success("Proposition prête : vérifiez les photos et le texte, puis créez le produit.");
          else toast.warning("Proposition partielle : certaines parties n'ont pas pu être générées (détails ci-dessous).");
        } else setError(result.message);
      } catch {
        setError("Pas de réponse. Vérifiez votre connexion internet et réessayez, ou remplissez la fiche manuellement.");
      } finally {
        onGenerating(false);
      }
    });
  }

  function reset() {
    if (draft) void discardProductDraftAction(draft.draftId);
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
    setError(null);
    onReset();
  }

  return (
    <Card className="border-violet-200">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4 text-violet-600" aria-hidden />
          Générer avec l&apos;IA
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        {draft ? (
          <>
            <ul className="grid gap-1.5 text-sm">
              <PartLine label={STEPS[0]!} part={draft.studio} />
              {draft.extras.map((extra) => (
                <PartLine key={extra.slot} label={extra.kind === "ai" ? extra.label : `Montage : ${extra.label.toLowerCase()}`} part={extra.part} />
              ))}
              <PartLine label={STEPS[2]!} part={draft.text} />
            </ul>
            <p className="text-sm text-muted-foreground">
              Relisez le nom et la description ci-dessous, choisissez les photos à garder, puis cliquez sur « Créer le produit ».
            </p>
            <div>
              <Button type="button" variant="outline" size="sm" onClick={reset} disabled={disabled}>
                <RotateCcw className="size-4" aria-hidden />
                Recommencer avec d&apos;autres photos
              </Button>
            </div>
          </>
        ) : isPending ? (
          <div className="grid gap-3" aria-live="polite">
            <ul className="grid gap-1.5 text-sm">
              {[
                STEPS[0]!,
                ...(extraCount === 0 ? [] : [extraKind === "ai" ? `${extraCount} photo${extraCount > 1 ? "s" : ""} IA ${sceneBackground === "white" ? "sur fond blanc" : "mise" + (extraCount > 1 ? "s" : "") + " en scène"} (OpenAI)` : `${extraCount} montage${extraCount > 1 ? "s" : ""} avec le produit d'origine`]),
                ...(configured ? [STEPS[2]!] : []),
              ].map((step) => (
                <li key={step} className="flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
                  {step}
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">
              {aiScenes ? "Génération en cours, environ une minute. Ne fermez pas la page." : "Génération en cours, quelques secondes…"}
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-[12rem_1fr] sm:items-start">
              <div className="grid content-start gap-2">
                {photos.length === 0 ? (
                  <ImageDropzone
                    label="Photo du produit"
                    hint="Face avant, produit bien visible"
                    pending={false}
                    disabled={disabled}
                    onFile={addPhoto}
                    className="aspect-square w-full"
                  />
                ) : (
                  <ol className="grid grid-cols-2 gap-2" aria-label="Photos fournies à l'IA">
                    {photos.map((photo, index) => (
                      <li key={photo.id} className={index === 0 ? "col-span-2" : undefined}>
                        <div className="relative aspect-square overflow-hidden rounded-lg border bg-muted/30">
                          {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:) */}
                          <img
                            src={photo.url}
                            alt={index === 0 ? "Photo principale du produit" : `Photo de référence ${index + 1}`}
                            className="absolute inset-0 size-full object-contain"
                          />
                          <span className="absolute bottom-1.5 left-1.5 rounded bg-background/90 px-1.5 py-0.5 text-[11px] font-medium shadow-sm">
                            {index === 0 ? "1 · Principale" : `${index + 1} · Référence`}
                          </span>
                          <div className="absolute top-1.5 right-1.5 flex gap-1">
                            {index > 0 && (
                              <Button
                                type="button"
                                size="icon"
                                variant="secondary"
                                onClick={() => makeMain(photo)}
                                disabled={disabled}
                                aria-label={`Utiliser la photo ${index + 1} comme photo principale`}
                                title="Utiliser comme photo principale"
                                className="size-7 shadow-sm"
                              >
                                <Star className="size-3.5" aria-hidden />
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon"
                              variant="secondary"
                              onClick={() => removePhoto(photo)}
                              disabled={disabled}
                              aria-label={`Retirer la photo ${index + 1}`}
                              title="Retirer"
                              className="size-7 shadow-sm"
                            >
                              <X className="size-4" aria-hidden />
                            </Button>
                          </div>
                        </div>
                      </li>
                    ))}
                    {photos.length < MAX_AI_PHOTOS && (
                      <li>
                        <ImageDropzone
                          label="Ajouter"
                          hint="Dos, étiquette, détail"
                          pending={false}
                          disabled={disabled}
                          onFile={addPhoto}
                          className="aspect-square w-full p-2"
                        />
                      </li>
                    )}
                  </ol>
                )}
                <p className="text-xs text-muted-foreground">
                  1 à {MAX_AI_PHOTOS} photos du <strong>même</strong> produit ({ACCEPTED_FORMATS_LABEL}). La 1re est traitée (fond blanc, photos) ; les autres aident
                  l&apos;IA à lire la marque, l&apos;étiquette et les détails, sans être publiées. Une photo du dos ou d&apos;un autre côté
                  en 2e position sert aussi à la 2e photo supplémentaire (cette autre face, au lieu d&apos;un autre angle).
                </p>
              </div>
              <div className="grid gap-3 text-sm">
                <p>
                  À partir de vos photos, en un clic : photo principale sur fond blanc (<strong>produit strictement identique</strong>), photos
                  supplémentaires au choix, nom, description (sans prix, sans caractéristique inventée) et catégorie choisie en comparant
                  avec les produits déjà rangés dans votre catalogue.
                </p>

                <fieldset className="grid gap-2" disabled={disabled}>
                  <legend className="mb-1 font-medium">Photos supplémentaires</legend>
                  <div role="radiogroup" aria-label="Nombre de photos supplémentaires" className="flex w-fit gap-1 rounded-lg bg-muted p-1">
                    {EXTRA_COUNTS.map((count) => (
                      <label
                        key={count}
                        className={`cursor-pointer rounded-md px-3 py-1.5 font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
                          extraCount === count ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <input type="radio" name="ai-extra-count" value={count} checked={extraCount === count} onChange={() => setExtraCount(count)} className="sr-only" />
                        {count === 0 ? "Aucune" : count}
                      </label>
                    ))}
                  </div>
                  {extraCount > 0 && (
                    <div className="grid gap-1.5">
                      {([
                        [
                          "montage",
                          "Montages avec le produit d'origine",
                          `Studio, table en bois${photoCount > 1 ? " (avec la photo 2 : son autre face)" : ""}. Produit identique au pixel près. Gratuit.`,
                        ],
                        [
                          "ai",
                          "Photos générées par l'IA",
                          `Redessinées par OpenAI (à vérifier), ${formatUsd(scenePhotoCost)} par photo${photoCount > 1 ? ` (${photoCount} photos de référence envoyées)` : ""}, environ une minute.`,
                        ],
                      ] as const).map(([kind, label, hint]) => (
                        <label
                          key={kind}
                          className={`flex items-start gap-2 rounded-lg border p-2.5 ${kind === "ai" && !configured ? "opacity-60" : "cursor-pointer"} ${extraKind === kind ? "border-primary bg-primary/5" : ""}`}
                        >
                          <input
                            type="radio"
                            name="ai-extra-kind"
                            value={kind}
                            checked={extraKind === kind}
                            disabled={kind === "ai" && !configured}
                            onChange={() => setExtraKind(kind)}
                            className="mt-0.5 accent-primary"
                          />
                          <span className="grid gap-0.5">
                            <span className="font-medium">{label}</span>
                            <span className="text-xs text-muted-foreground">{hint}</span>
                          </span>
                        </label>
                      ))}
                      {aiScenes && (
                        <div className="grid gap-1 pl-6" role="radiogroup" aria-label="Fond des photos générées par l'IA">
                          <span className="text-xs font-medium">Fond des photos IA</span>
                          <div className="flex flex-wrap gap-1.5">
                            {([
                              ["white", "Blanc pur #FFFFFF (recommandé)"],
                              ["scene", "Mise en scène (table, studio)"],
                            ] as const).map(([value, label]) => (
                              <label
                                key={value}
                                className={`inline-flex h-8 cursor-pointer items-center rounded-full border px-3 text-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${sceneBackground === value ? "border-primary bg-primary/5 font-medium" : ""}`}
                              >
                                <input
                                  type="radio"
                                  name="ai-scene-background"
                                  value={value}
                                  checked={sceneBackground === value}
                                  onChange={() => setSceneBackground(value)}
                                  className="sr-only"
                                />
                                {label}
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </fieldset>

                <div className="grid gap-1.5">
                  <div className="flex items-baseline justify-between">
                    <Label htmlFor="ai-notes">Notes pour l&apos;IA <span className="font-normal text-muted-foreground">(facultatif)</span></Label>
                    <span className="text-xs tabular-nums text-muted-foreground">{notes.length}/{NOTES_MAX}</span>
                  </div>
                  <Textarea
                    id="ai-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value.slice(0, NOTES_MAX))}
                    maxLength={NOTES_MAX}
                    rows={3}
                    disabled={disabled || !configured}
                    placeholder="Ex. : marque Spontex, lot de 10, face abrasive pour casseroles, convient aux surfaces fragiles…"
                  />
                  <p className="text-xs text-muted-foreground">
                    Matière, marque, taille, usage, argument clé… L&apos;IA s&apos;appuie dessus en priorité pour le nom et la description.
                  </p>
                </div>

                <p className="text-sm" aria-live="polite">
                  Coût estimé de cette génération : <strong>{formatUsd(cost)}</strong>
                  {aiScenes && <span className="text-muted-foreground"> (dont {extraCount} × {formatUsd(scenePhotoCost).replace("≈ ", "")} de photos IA)</span>}
                  {configured && photoCount > 1 && <span className="text-muted-foreground"> · {photoCount} photos lues par l&apos;IA</span>}
                </p>
                {!configured && (
                  <p className="flex items-start gap-1.5 text-amber-800">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>
                      La rédaction automatique n&apos;est pas disponible : aucune clé API OpenAI valide n&apos;est configurée. Seules les photos
                      (fond blanc et montages) seront préparées. Ajoutez la clé dans{" "}
                      <Link href="/admin/parametres#ia" className="font-medium underline underline-offset-2">
                        Paramètres › Assistant IA
                      </Link>
                      .
                    </span>
                  </p>
                )}
                <div>
                  <Button type="button" onClick={generate} disabled={photos.length === 0 || disabled}>
                    <Sparkles className="size-4" aria-hidden />
                    Générer avec l&apos;IA
                  </Button>
                </div>
              </div>
            </div>
            {error && (
              <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {error}
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function PartLine({ label, part }: { label: string; part: DraftPart<unknown> | undefined }) {
  if (!part) return null;
  if (part.ok) {
    return (
      <li className="flex items-center gap-2">
        <CircleCheck className="size-4 text-emerald-600" aria-hidden />
        {label}
      </li>
    );
  }
  return (
    <li className={`grid gap-0.5 ${part.accountAction ? "text-amber-800" : "text-destructive"}`}>
      <span className="flex items-center gap-2">
        {part.accountAction ? <TriangleAlert className="size-4 shrink-0" aria-hidden /> : <CircleAlert className="size-4 shrink-0" aria-hidden />}
        {label} : non générée
      </span>
      <span className="pl-6 text-xs break-words">
        {part.message}
        {part.accountAction && (
          <>
            {" "}
            <Link href="/admin/parametres#ia" className="underline">État de l&apos;assistant IA</Link>
          </>
        )}
      </span>
    </li>
  );
}
