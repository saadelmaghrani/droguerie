// Recherche rapide (nom, marque, description, référence). Formulaire GET : fonctionne sans JavaScript,
// et <Form> de Next.js navigue sans recharger la page quand JavaScript est actif.
// Police ≥ 16 px sur mobile (text-base) : en dessous, iOS/Safari zoome sur le champ quand il reçoit le focus.
// 14 px (text-sm) seulement à partir de 768 px. Le zoom de l'utilisateur reste autorisé (viewport inchangé).
import Form from "next/form";
import { Search } from "lucide-react";
import type { FormEventHandler, ReactNode, Ref } from "react";
import { ImageSearchButton, ImageSearchPanel } from "./image-search";

export function SearchBox({
  action = "/produits",
  defaultValue = "",
  placeholder = "Rechercher un produit…",
  autoFocus = false,
  size = "md",
  id = `search-${size}`,
  inputRef,
  onSubmit,
  trailing,
}: {
  action?: string;
  defaultValue?: string;
  placeholder?: string;
  autoFocus?: boolean;
  size?: "md" | "lg";
  /** Identifiant du champ (unique dans la page). */
  id?: string;
  inputRef?: Ref<HTMLInputElement>;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  /** Bouton placé à droite, dans le champ (ex. « Fermer la recherche » de l'en-tête). */
  trailing?: ReactNode;
}) {
  return (
    <Form action={action} role="search" className="relative w-full" onSubmit={onSubmit}>
      <label htmlFor={id} className="sr-only">Rechercher un produit</label>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        ref={inputRef}
        id={id}
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder={placeholder}
        autoFocus={autoFocus}
        maxLength={100}
        enterKeyHint="search"
        autoComplete="off"
        className={`w-full rounded-full border border-slate-300 bg-white pl-10 text-slate-900 shadow-sm outline-none placeholder:text-slate-400 focus:border-[var(--brand)] focus:ring-3 focus:ring-[var(--brand)]/20 ${trailing ? "pr-20" : "pr-11"} ${size === "lg" ? "h-12 text-base" : "h-10 text-base md:text-sm"}`}
      />
      {/* Caméra (recherche par image, si disponible) puis bouton éventuel (ex. ✕) */}
      <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center">
        <ImageSearchButton anchor={id} />
        {trailing}
      </div>
      <ImageSearchPanel anchor={id} />
    </Form>
  );
}
