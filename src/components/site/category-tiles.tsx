// Tuiles « Nos catégories » de l'accueil : 4 au départ, bouton « Voir plus » pour tout afficher.
// Toutes les tuiles sont dans le HTML (liens lus par Google) ; au-delà de 4, elles sont masquées
// tant que le visiteur n'a pas déplié la liste. Pas de bouton s'il y a 4 catégories ou moins.
// Rendu SERVEUR (images, pictogrammes) : seul le bouton est un composant navigateur (category-tiles-toggle.tsx).
import Link from "next/link";
import { CategoryIcon } from "@/lib/category-icons";
import { mediaSrcSet, mediaUrl } from "@/lib/media";
import type { PublicCategory } from "@/server/catalogue/queries";
import { CategoryTilesToggle } from "./category-tiles-toggle";

export const INITIAL_CATEGORIES = 4;

/** `eager` : section en haut de l'accueil → images des premières tuiles chargées tout de suite (pas en différé). */
export function CategoryTiles({ categories, eager = false }: { categories: PublicCategory[]; eager?: boolean }) {
  return (
    <CategoryTilesToggle hiddenCount={categories.length - INITIAL_CATEGORIES}>
      {categories.map((c, index) => (
        <li key={c.id} className={index >= INITIAL_CATEGORIES ? "in-data-[expanded=false]:hidden" : undefined}>
          <Link
            href={`/categories/${c.slug}`}
            className="group flex h-full items-center gap-3 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200 transition hover:bg-white hover:shadow-md focus-visible:outline-2 focus-visible:outline-[var(--brand)] sm:flex-col sm:items-stretch"
          >
              <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-white sm:aspect-[4/3] sm:size-auto">
                {c.coverKey ? (
                  // Image personnalisée : remplit la tuile. Photo produit (fond blanc) : entière, centrée.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={mediaUrl(c.coverKey, 320)}
                    srcSet={c.coverIsCustom ? mediaSrcSet(c.coverKey, "category") : undefined}
                    sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 56px"
                    alt=""
                    loading={eager && index < INITIAL_CATEGORIES ? "eager" : "lazy"}
                    decoding="async"
                    className={`absolute inset-0 size-full ${c.coverIsCustom ? "object-cover" : "object-contain p-1"}`}
                  />
                ) : (
                  <CategoryIcon icon={c.icon} className="absolute inset-0 m-auto size-7 text-[var(--brand)]" />
                )}
              </div>
              <span className="grid min-w-0">
                <span className="flex min-w-0 items-start gap-1.5 font-medium leading-snug text-slate-900">
                  <CategoryIcon icon={c.icon} className="mt-0.5 hidden size-4 shrink-0 text-[var(--brand)] sm:block" />
                  <span className="line-clamp-2 hyphens-auto">{c.name}</span>
                </span>
                <span className="text-xs text-slate-500">
                  {c.productCount} produit{c.productCount > 1 ? "s" : ""}
                </span>
              </span>
          </Link>
        </li>
      ))}
    </CategoryTilesToggle>
  );
}
