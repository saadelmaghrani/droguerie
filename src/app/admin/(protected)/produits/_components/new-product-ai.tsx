"use client";

// Page « Nouveau produit » : 1 à 4 photos du MÊME produit + UN bouton « Générer avec l'IA ».
// La 1re photo est traitée (fond blanc, images IA) ; les autres (dos, étiquette, détail) sont des
// références : lues par l'IA pour le texte et les détails, réduites dans le navigateur, jamais publiées.
// Le serveur prépare en une fois : photo principale fond blanc (produit intact), photos supplémentaires,
// nom + description + catégorie. Rien n'est enregistré avant « Créer le produit » (voir draft-photos.tsx).
// Les montages GRATUITS avec le produit d'origine (studio, table en bois) ne sont pas ici : section « Photos » de la
// fiche (montage-tool.tsx), utilisable avec ou sans l'IA.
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
  EXTRA_COUNTS,
  estimateGenerationUsd,
  formatUsd,
  MAX_AI_PHOTOS,
  NOTES_MAX_LENGTH as NOTES_MAX,
  TYPICAL_COST_USD,
  type ExtraCount,
} from "@/lib/ai-costs";
import { discardProductDraftAction, generateProductDraftAction } from "@/server/ai/actions";
import { slugify } from "@/lib/slug";
import type { DraftPart, DraftResult } from "@/server/ai/draft-service";
import { ImageDropzone } from "../../_components/image-dropzone";
import { shrinkImage } from "../../_components/shrink-image";
import { ProductBannerPreview } from "./product-banner-preview";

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

const STEPS = {
  studio: "Photo principale fond blanc (produit intact)",
  original: "Photo d'origine gardée telle quelle (arrière-plan d'origine)",
  text: "Nom et description",
} as const;

/**
 * Photo PRINCIPALE réduite dans le navigateur avant l'envoi : 2400 px max (plus grande taille conservée par le
 * serveur), JPEG qualité 0,92. Une photo de téléphone (4 à 8 Mo) part en ≈ 1 Mo : envoi et traitement bien plus
 * rapides, sans perte visible. Déjà petite, ou illisible par le navigateur (HEIC) : envoyée telle quelle.
 */
const MAIN_PHOTO_MAX_SIDE = 2400;

/** Durées indicatives (mesurées, docs/ai.md › Vitesse) affichées pendant la génération. */
const TYPICAL_SECONDS = { studio: "≈ 3 s", text: "≈ 3 à 6 s", aiScene: "≈ 25 à 40 s" } as const;

export function NewProductAi({
  configured,
  webSearch = false,
  draft,
  hints,
  disabled,
  onGenerating,
  onGenerated,
  onReset,
}: {
  configured: boolean;
  /** Recherche web active : nom et caractéristiques vérifiés sur les fiches réelles (coût affiché). */
  webSearch?: boolean;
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
  // Suivi visible pendant la génération : étape côté navigateur (préparation / envoi) et secondes écoulées.
  const [phase, setPhase] = useState<"prepare" | "generate">("prepare");
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!isPending) return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => {
      clearInterval(timer);
      setSeconds(0);
    };
  }, [isPending]);
  // Photos générées par l'IA (payantes) : aucune par défaut, choix explicite. Sans clé OpenAI : impossible.
  const [extraCountChoice, setExtraCount] = useState<ExtraCount>(0);
  const extraCount: ExtraCount = configured ? extraCountChoice : 0;
  const [notes, setNotes] = useState("");
  const aiScenes = extraCount > 0;
  const photoCount = Math.max(photos.length, 1);
  const cost = estimateGenerationUsd({ extraCount, openAiConfigured: configured, photoCount, webSearch });
  const scenePhotoCost = TYPICAL_COST_USD.aiScene + (photoCount - 1) * TYPICAL_COST_USD.aiScenePerExtraPhoto;

  // Aperçus locaux (blob:) libérés en quittant la page.
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  useEffect(() => {
    // Page de nouveau affichée (« Précédent » : la page quittée est cachée, pas détruite) : aperçus recréés.
    if (latest.current.length) setPhotos((current) => current.map((p) => ({ ...p, url: URL.createObjectURL(p.file) })));
    return () => latest.current.forEach((p) => URL.revokeObjectURL(p.url));
  }, []);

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
    setPhase("prepare");
    const data = new FormData();
    data.set("name", hints.name);
    data.set("categoryId", hints.categoryId);
    data.set("extraCount", String(extraCount));
    data.set("notes", notes);
    startTransition(async () => {
      try {
        // Toutes les photos réduites en même temps dans le navigateur (envoi léger).
        const [mainFile, ...shrunk] = await Promise.all([shrinkImage(main.file, MAIN_PHOTO_MAX_SIDE, 0.92), ...references.map((r) => shrinkReference(r.file))]);
        // Trop lourd pour être envoyé (photo non réduite, ex. HEIC) : explication claire, rien n'est envoyé.
        const sizeError = aiUploadSizeError([mainFile!.size, ...shrunk.map((f) => f.size)]);
        if (sizeError) {
          setError(sizeError);
          return;
        }
        data.set("file", mainFile!);
        for (const ref of shrunk) data.append("references", ref);
        setPhase("generate");
        const result = await generateProductDraftAction(data);
        if (result.ok) {
          onGenerated(result);
          const failures = [result.studio, result.text, ...result.extras.map((e) => e.part)].filter((p) => p && !p.ok).length;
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
              {draft.studio ? (
                <PartLine label={STEPS.studio} part={draft.studio} />
              ) : (
                <PartLine label={STEPS.original} part={{ ok: true, value: null }} />
              )}
              {draft.extras.map((extra) => (
                <PartLine key={extra.slot} label={`Photo IA : ${extra.label.toLowerCase()}`} part={extra.part} />
              ))}
              <PartLine label={STEPS.text} part={draft.text} />
              {draft.text.ok && draft.text.value.sources?.length ? <WebSources sources={draft.text.value.sources} /> : null}
            </ul>
            {draft.banner && (
              <ProductBannerPreview
                url={draft.banner.url}
                format={draft.banner.format}
                bytes={draft.banner.bytes}
                fileName={draft.text.ok ? slugify(draft.text.value.name) : "banniere"}
              />
            )}
            <p className="text-sm text-muted-foreground">
              Relisez le texte, choisissez les photos (montages gratuits dans « Photos »), puis « Créer le produit ».
            </p>
            <div>
              <Button type="button" variant="outline" size="sm" onClick={reset} disabled={disabled}>
                <RotateCcw className="size-4" aria-hidden />
                Recommencer avec d&apos;autres photos
              </Button>
            </div>
          </>
        ) : isPending ? (
          <div className="grid gap-3" data-ai-progress={phase}>
            <p className="flex items-center gap-2 text-sm font-medium" aria-live="polite">
              <Loader2 className="size-4 animate-spin text-violet-600" aria-hidden />
              {phase === "prepare" ? "Préparation des photos…" : "Génération en cours…"}
              <span className="font-normal tabular-nums text-muted-foreground" aria-hidden>
                {seconds} s
              </span>
            </p>
            {/* Étapes menées EN PARALLÈLE par le serveur, avec leur durée habituelle. */}
            <ul className="grid gap-1.5 text-sm text-muted-foreground">
              {[
                ...(configured ? [[STEPS.text, TYPICAL_SECONDS.text] as const] : []),
                // « Aucune » photo IA : pas de détourage, photo d'origine gardée telle quelle.
                extraCount === 0 ? ([STEPS.original, "immédiat"] as const) : ([STEPS.studio, TYPICAL_SECONDS.studio] as const),
                ...(extraCount === 0 ? [] : [[`${extraCount} photo${extraCount > 1 ? "s" : ""} IA sur fond blanc (OpenAI)`, TYPICAL_SECONDS.aiScene] as const]),
              ].map(([step, typical]) => (
                <li key={step} className="flex items-center gap-2">
                  <span className="size-1.5 shrink-0 rounded-full bg-violet-400 motion-safe:animate-pulse" aria-hidden />
                  <span className="text-foreground">{step}</span>
                  <span className="tabular-nums">{typical}</span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">
              {aiScenes
                ? "Les photos IA sont les plus longues : environ 30 s à 1 min au total. Ne fermez pas la page."
                : "Environ 5 à 10 secondes. Ne fermez pas la page."}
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
              </div>
              <div className="grid gap-3 text-sm">
                <p>
                  En un clic : nom, description et catégorie d&apos;après votre catalogue. Photos : avec « Aucune », votre
                  photo est gardée <strong>telle quelle</strong> (arrière-plan d&apos;origine). Avec 1 ou 2 photos IA, s&apos;y
                  ajoutent une photo fond blanc (produit identique) et des photos studio IA : emballage restauré comme neuf
                  (textes recopiés, à vérifier). Pour un lot de pièces (agrafes, vis, injecteurs…), la 1re montre aussi
                  quelques pièces devant ; la 2e garde <strong>votre emballage d&apos;origine</strong> avec un échantillon
                  du contenu.
                </p>

                <fieldset className="grid gap-2" disabled={disabled || !configured}>
                  <legend className="mb-1 font-medium">
                    Photos générées par l&apos;IA <span className="font-normal text-muted-foreground">(option payante)</span>
                  </legend>
                  <div role="radiogroup" aria-label="Nombre de photos générées par l'IA" className={`flex w-fit gap-1 rounded-lg bg-muted p-1 ${configured ? "" : "opacity-60"}`}>
                    {EXTRA_COUNTS.map((count) => (
                      <label
                        key={count}
                        className={`rounded-md px-3 py-1.5 font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${configured ? "cursor-pointer" : ""} ${
                          extraCount === count ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <input type="radio" name="ai-extra-count" value={count} checked={extraCount === count} onChange={() => setExtraCount(count)} className="sr-only" />
                        {count === 0 ? "Aucune" : count}
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {extraCount === 0
                      ? "Aucune : photo d'origine gardée telle quelle, sans détourage. Décor possible ensuite avec « Créer un montage »."
                      : `Fond blanc, redessinées (à vérifier) · ${formatUsd(scenePhotoCost)} par photo · ≈ 1 min.`}
                  </p>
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
                    placeholder="Entrer les précisions ici"
                  />
                  <p className="text-xs text-muted-foreground">
                    Marque, matière, taille, usage… utilisés en priorité pour le texte.
                    {webSearch && " Une marque ou une référence lisible est vérifiée sur les fiches du fabricant et des quincailleries en ligne."}
                  </p>
                </div>

                <p className="text-sm" aria-live="polite">
                  Coût estimé : <strong>{formatUsd(cost)}</strong>
                  {aiScenes && <span className="text-muted-foreground"> (dont {extraCount} × {formatUsd(scenePhotoCost).replace("≈ ", "")} de photos IA)</span>}
                  {configured && photoCount > 1 && <span className="text-muted-foreground"> · {photoCount} photos lues par l&apos;IA</span>}
                  {configured && webSearch && <span className="text-muted-foreground"> · vérification web comprise</span>}
                </p>
                {!configured && (
                  <p className="flex items-start gap-1.5 text-amber-800">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>
                      Aucune clé OpenAI valide : ni texte ni photo IA, votre photo sera gardée telle quelle. Ajoutez la clé dans{" "}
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

/** Pages consultées par la recherche web : pour vérifier le nom et les caractéristiques (jamais dans la fiche). */
function WebSources({ sources }: { sources: { url: string; title: string }[] }) {
  return (
    <li className="ml-6 text-xs text-muted-foreground" data-web-sources>
      Vérifié sur le web :{" "}
      {sources.map((s, i) => (
        <span key={s.url}>
          {i > 0 && " · "}
          <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2 hover:text-foreground">
            {s.title}
          </a>
        </span>
      ))}
    </li>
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
