"use client";

// Bouton « Voir plus / Voir moins » des tuiles de catégories (category-tiles.tsx). Seule partie interactive :
// les tuiles elles-mêmes (images, pictogrammes) sont rendues par le serveur et passées en `children`.
// Les tuiles au-delà des 4 premières portent la classe `in-data-[expanded=false]:hidden` : masquées tant que la
// liste n'est pas dépliée (aussi sans JavaScript : la liste démarre repliée).
import { useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function CategoryTilesToggle({ hiddenCount, children }: { hiddenCount: number; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  function toggle() {
    setExpanded((open) => !open);
    // « Voir moins » : si le haut de la liste est sorti de l'écran, on y revient.
    if (expanded && listRef.current && listRef.current.getBoundingClientRect().top < 0) {
      listRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <div className="grid gap-4">
      <ul ref={listRef} id={listId} data-expanded={expanded} className="grid scroll-mt-28 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {children}
      </ul>
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={expanded}
          aria-controls={listId}
          className="inline-flex h-11 items-center justify-center gap-2 justify-self-center rounded-full bg-white px-5 text-sm font-medium text-slate-900 shadow-sm ring-1 ring-slate-300 transition hover:bg-slate-50 hover:ring-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
        >
          {expanded ? "Voir moins" : `Voir plus de catégories (${hiddenCount})`}
          <ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden />
        </button>
      )}
    </div>
  );
}
