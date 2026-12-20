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
import { Camera, Loader2, X } from "lucide-react";
import { ProductPlaceholder } from "@/components/catalogue/product-placeholder";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { IMAGE_SEARCH_MAX_BYTES } from "@/lib/image-search";
import { mediaUrl } from "@/lib/media";
import type { ProductCardData } from "@/server/catalogue/queries";

type State =
  | { step: "idle" }
  | { step: "analyzing" }
  | { step: "done"; keywords: string[]; products: ProductCardData[] }
  | { step: "error"; message: string };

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
  const runRef = useRef(0); // une seule analyse « vivante » : une fenêtre fermée ignore sa réponse
  const pathname = usePathname();

  const close = useCallback(() => {
    runRef.current++;
    setState({ step: "idle" });
  }, []);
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
    if (!file.type.startsWith("image/")) return setState({ step: "error", message: "Ce fichier n'est pas une image." });
    setState({ step: "analyzing" });
    try {
      const blob = await shrink(file);
      if (blob.size > IMAGE_SEARCH_MAX_BYTES) return setState({ step: "error", message: "Image trop lourde (5 Mo maximum)." });
      const body = new FormData();
      body.set("image", blob, "photo.jpg");
      const response = await fetch("/api/search/image", { method: "POST", body });
      const data = (await response.json().catch(() => null)) as
        | { ok: true; keywords: string[]; products: ProductCardData[] }
        | { ok: false; message?: string }
        | null;
      if (run !== runRef.current) return;
      if (data?.ok) setState({ step: "done", keywords: data.keywords, products: data.products });
      else setState({ step: "error", message: data?.message ?? "La recherche par image a échoué. Réessayez." });
    } catch {
      if (run === runRef.current) setState({ step: "error", message: "Connexion impossible. Vérifiez votre réseau et réessayez." });
    }
  }

  const value = useMemo(() => ({ enabled, pick }), [enabled, pick]);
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
            {/* Popover ancrée sous la barre d'en-tête : pleine largeur sur mobile ; sur ordinateur, large (44 rem) et alignée sur le bord droit du contenu du site. */}
            <DialogContent
              showCloseButton={false}
              className="top-[4.5rem] flex max-h-[min(32rem,calc(100dvh-6rem))] translate-y-0 flex-col gap-0 overflow-hidden p-0 border border-slate-200 bg-white shadow-xl ring-0 sm:right-[max(1rem,calc((100vw-72rem)/2+1rem))] sm:left-auto sm:w-[min(44rem,calc(100vw-2rem))] sm:max-w-none sm:translate-x-0"
              data-image-search-dialog
              onOpenAutoFocus={(event) => event.preventDefault()}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
                <DialogTitle className="text-base font-bold text-slate-900">Produits trouvés</DialogTitle>
                <DialogDescription className="sr-only">Produits du catalogue qui ressemblent à votre photo.</DialogDescription>
                <button
                  type="button"
                  aria-label="Fermer"
                  onClick={close}
                  className="inline-flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <div aria-live="polite" className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-image-search-scroll>
                {state.step === "analyzing" && (
                  <div data-image-search-status="analyzing">
                    <p className="flex items-center gap-2.5 px-4 py-3 text-sm text-slate-700">
                      <Loader2 className="size-4 animate-spin text-[var(--brand)]" aria-hidden /> Recherche en cours...
                    </p>
                    <ul aria-hidden>
                      {[0, 1, 2].map((row) => (
                        <li key={row} className="flex items-center gap-3 border-t border-slate-200 px-4 py-3">
                          <div className="size-14 shrink-0 animate-pulse rounded-xl bg-slate-200" />
                          <div className="grid flex-1 gap-2">
                            <div className="h-3.5 w-11/12 animate-pulse rounded bg-slate-200" />
                            <div className="h-3 w-1/3 animate-pulse rounded bg-slate-200" />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {state.step === "done" && state.products.length > 0 && (
                  <ul data-image-search-status="done">
                    {state.products.map((product) => (
                      <li key={product.id} className="flex items-center gap-3 border-t border-slate-200 px-4 py-3 first:border-t-0">
                        <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
                          {product.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={mediaUrl(product.image.key, 320)} alt="" loading="lazy" className="absolute inset-0 size-full object-contain" />
                          ) : (
                            <ProductPlaceholder icon={product.categoryIcon} className="absolute inset-0" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm leading-snug font-bold text-slate-900">{product.name}</p>
                          {product.reference && <p className="mt-0.5 truncate text-xs text-slate-500">Réf. {product.reference}</p>}
                          <Link
                            href={`/produits/${product.slug}`}
                            className="mt-1.5 inline-flex h-7 items-center rounded-full border border-slate-300 px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
                          >
                            Voir le produit
                          </Link>
                        </div>
                        {product.price !== null && (
                          <p className="shrink-0 self-start text-sm font-bold whitespace-nowrap text-red-600 tabular-nums" data-image-search-price>
                            {product.price.toFixed(2)} MAD
                          </p>
                        )}
                      </li>
                    ))}
                    {searchUrl && (
                      <li className="border-t border-slate-200 px-4 py-3 text-center">
                        <Link href={searchUrl} className="text-sm font-medium text-[var(--brand)] underline-offset-2 hover:underline">Voir tout dans le catalogue</Link>
                      </li>
                    )}
                  </ul>
                )}
                {state.step === "done" && state.products.length === 0 && (
                  <div className="px-4 py-6 text-center text-sm text-slate-600" data-image-search-status="empty">
                    <p className="font-medium text-slate-800">Aucun produit ne correspond à cette photo.</p>
                    <p className="mt-1">Essayez une photo du produit seul, bien éclairée, ou la recherche par mots.</p>
                  </div>
                )}
                {state.step === "error" && (
                  <div className="px-4 py-6 text-center text-sm text-red-700" role="alert" data-image-search-status="error">
                    {state.message}
                  </div>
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
