"use client";

// Recherche par image : bouton caméra du champ de recherche + fenêtre de résultats.
// Tout l'état vit ICI, dans un fournisseur monté une fois pour tout le site (SiteShell) : la fenêtre ne disparaît
// pas quand la recherche de l'en-tête se replie. Le bouton caméra n'existe que si le serveur l'autorise
// (IA activée et configurée) — sinon ce fournisseur n'affiche rien.
//   - choix du fichier : accept="image/*" (sur mobile : appareil photo OU galerie, au choix du système) ;
//   - la photo est réduite dans le navigateur (1024 px, JPEG) avant l'envoi : rapide, et loin sous la limite de 5 Mo ;
//   - POST /api/search/image ; aperçu + « Analyse de l'image… » pendant l'attente ; produits trouvés dans la fenêtre.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Camera, Loader2 } from "lucide-react";
import { ProductGrid } from "@/components/site/product-card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IMAGE_SEARCH_MAX_BYTES } from "@/lib/image-search";
import type { ProductCardData } from "@/server/catalogue/queries";

type State =
  | { step: "idle" }
  | { step: "analyzing"; preview: string }
  | { step: "done"; preview: string; keywords: string[]; products: ProductCardData[] }
  | { step: "error"; preview: string | null; message: string };

const Ctx = createContext<{ enabled: boolean; pick: () => void }>({ enabled: false, pick: () => {} });

/** Photo réduite (1024 px, JPEG) ; en cas d'échec (format que le navigateur ne lit pas), la photo d'origine si elle est assez légère. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (blob) return blob;
  } catch {
    // repli ci-dessous
  }
  return file;
}

export function ImageSearchProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ step: "idle" });
  const previewRef = useRef<string | null>(null);
  const runRef = useRef(0); // une seule analyse « vivante » : une fenêtre fermée ignore sa réponse
  const pathname = usePathname();

  const releasePreview = useCallback(() => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
  }, []);
  const close = useCallback(() => {
    runRef.current++;
    releasePreview();
    setState({ step: "idle" });
  }, [releasePreview]);
  useEffect(() => () => releasePreview(), [releasePreview]);
  // Nouvelle page (clic sur un produit…) : la fenêtre se ferme.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    close();
  }, [pathname, close]);

  const pick = useCallback(() => inputRef.current?.click(), []);

  async function onFile(file: File) {
    const run = ++runRef.current;
    releasePreview();
    const preview = URL.createObjectURL(file);
    previewRef.current = preview;
    if (!file.type.startsWith("image/")) return setState({ step: "error", preview: null, message: "Ce fichier n'est pas une image." });
    setState({ step: "analyzing", preview });
    try {
      const blob = await shrink(file);
      if (blob.size > IMAGE_SEARCH_MAX_BYTES) return setState({ step: "error", preview, message: "Image trop lourde (5 Mo maximum)." });
      const body = new FormData();
      body.set("image", blob, "photo.jpg");
      const response = await fetch("/api/search/image", { method: "POST", body });
      const data = (await response.json().catch(() => null)) as
        | { ok: true; keywords: string[]; products: ProductCardData[] }
        | { ok: false; message?: string }
        | null;
      if (run !== runRef.current) return;
      if (data?.ok) setState({ step: "done", preview, keywords: data.keywords, products: data.products });
      else setState({ step: "error", preview, message: data?.message ?? "La recherche par image a échoué. Réessayez." });
    } catch {
      if (run === runRef.current) setState({ step: "error", preview, message: "Connexion impossible. Vérifiez votre réseau et réessayez." });
    }
  }

  const value = useMemo(() => ({ enabled, pick }), [enabled, pick]);
  const preview = state.step === "idle" ? null : state.preview;
  const searchUrl = state.step === "done" && state.keywords[0] ? `/produits?q=${encodeURIComponent(state.keywords[0])}` : null;

  return (
    <Ctx.Provider value={value}>
      {children}
      {enabled && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            tabIndex={-1}
            aria-hidden
            data-image-search-input
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = ""; // permet de rechoisir la même photo
              if (file) void onFile(file);
            }}
          />
          <Dialog open={state.step !== "idle"} onOpenChange={(open) => !open && close()}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl" data-image-search-dialog>
              <DialogHeader>
                <DialogTitle>Recherche par image</DialogTitle>
                <DialogDescription className="sr-only">Produits du catalogue qui ressemblent à votre photo.</DialogDescription>
              </DialogHeader>
              <div className="flex items-center gap-3">
                {preview && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview} alt="Votre photo" className="size-16 shrink-0 rounded-lg object-cover ring-1 ring-slate-200" />
                )}
                <div className="min-w-0 text-sm" aria-live="polite">
                  {state.step === "analyzing" && (
                    <p className="flex items-center gap-2 text-slate-700" data-image-search-status="analyzing">
                      <Loader2 className="size-4 animate-spin" aria-hidden /> Analyse de l&apos;image…
                    </p>
                  )}
                  {state.step === "done" && (
                    <div data-image-search-status="done">
                      <p className="text-slate-700">{state.products.length ? "Produits correspondant à votre photo :" : "Aucun produit correspondant à cette photo."}</p>
                      {state.keywords.length > 0 && (
                        <ul className="mt-1.5 flex flex-wrap gap-1.5">
                          {state.keywords.map((keyword) => (
                            <li key={keyword} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">{keyword}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {state.step === "error" && (
                    <p className="text-red-700" role="alert" data-image-search-status="error">{state.message}</p>
                  )}
                </div>
              </div>
              {state.step === "done" && state.products.length > 0 && <ProductGrid products={state.products} />}
              {state.step === "done" && state.products.length === 0 && (
                <p className="text-sm text-slate-600">Essayez une autre photo (produit seul, bien éclairé) ou la recherche par mots.</p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={pick} className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-300 px-4 text-sm text-slate-800 hover:bg-slate-50">
                  <Camera className="size-4" aria-hidden /> Autre photo
                </button>
                {searchUrl && (
                  <Link href={searchUrl} className="text-sm font-medium text-[var(--brand)] underline-offset-2 hover:underline">
                    Voir tout dans le catalogue
                  </Link>
                )}
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}
    </Ctx.Provider>
  );
}

/** Bouton caméra du champ de recherche. N'affiche rien si la recherche par image n'est pas disponible. */
export function ImageSearchButton() {
  const { enabled, pick } = useContext(Ctx);
  if (!enabled) return null;
  return (
    <button
      type="button"
      aria-label="Rechercher par image"
      title="Rechercher par image"
      onClick={pick}
      data-image-search-button
      className="inline-flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
    >
      <Camera className="size-[18px]" aria-hidden />
    </button>
  );
}
