"use client";

// Recherche de l'en-tête, repliée par défaut : seul le bouton 🔍 est affiché (à côté de « Accès client » et
// « Catalogue »). Au clic, le champ s'ouvre avec le curseur dedans :
//   - ordinateur (≥ 768 px) : à la place du bouton, dans la barre ;
//   - mobile : sur toute la largeur, juste sous la barre.
// Fermeture : Échap, bouton ✕, clic à l'extérieur si le champ est vide, changement de page, recherche lancée.
// La recherche elle-même est inchangée (SearchBox : formulaire GET vers /produits?q=…).
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Search, X } from "lucide-react";
import { SearchBox } from "./search-box";

export const HEADER_SEARCH_ID = "header-search";

export function HeaderSearch({ initiallyOpen = false }: { initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Nouvelle page (lien, recherche, retour arrière) : la recherche se replie.
  const pathname = usePathname();
  const [shownFor, setShownFor] = useState(pathname);
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setOpen(false);
  }

  const openSearch = () => {
    // Rendu synchrone puis focus dans le même geste : indispensable pour ouvrir le clavier sur iOS.
    flushSync(() => setOpen(true));
    inputRef.current?.focus();
  };
  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) requestAnimationFrame(() => toggleRef.current?.focus());
  };

  // Clic (ou toucher) à l'extérieur : on replie seulement si rien n'a été saisi.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      if ((inputRef.current?.value ?? "").trim() === "") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div ref={rootRef} className="flex items-center" data-header-search={open ? "open" : "closed"}>
      {!open && (
        <button
          ref={toggleRef}
          type="button"
          aria-label="Rechercher un produit"
          title="Rechercher"
          aria-expanded={false}
          aria-controls={HEADER_SEARCH_ID}
          onClick={openSearch}
          className="inline-flex size-10 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
        >
          <Search className="size-5" aria-hidden />
        </button>
      )}
      {open && (
        <div
          id={HEADER_SEARCH_ID}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            close(true);
          }}
          className="absolute inset-x-0 top-full border-b border-slate-200 bg-white px-4 py-2.5 shadow-sm md:static md:w-64 md:border-0 md:bg-transparent md:p-0 md:shadow-none lg:w-80"
        >
          <SearchBox
            id={`${HEADER_SEARCH_ID}-input`}
            inputRef={inputRef}
            onSubmit={() => setOpen(false)}
            trailing={
              <button
                type="button"
                aria-label="Fermer la recherche"
                onClick={() => close(true)}
                className="inline-flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
              >
                <X className="size-4" aria-hidden />
              </button>
            }
          />
        </div>
      )}
    </div>
  );
}
