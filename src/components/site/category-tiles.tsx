// Tuiles « Nos catégories » de l'accueil : 4 au départ, bouton « Voir plus » pour tout afficher.
// Toutes les tuiles sont dans le HTML (liens lus par Google) ; au-delà de 4, elles sont masquées
// tant que le visiteur n'a pas déplié la liste. Pas de bouton s'il y a 4 catégories ou moins.
// Rendu SERVEUR (images, pictogrammes) : seul le bouton est un composant navigateur (category-tiles-toggle.tsx).
//
// Couverture (CategoryCover), cadre 4:3 identique pour toutes les tuiles (aucun décalage au chargement) :
//   1. image de la catégorie (admin ou générée par l'IA, style studio commun) : plein cadre ;
//   2. sinon photo principale d'un produit : entière, sur fond blanc ;
//   3. sinon le pictogramme, sur un fond teinté de la couleur du magasin.
// Images légères : WebP 320 / 800 (srcset + sizes : le navigateur prend la plus petite suffisante), différées
// (loading="lazy") sauf les 4 premières quand la section est en haut de l'accueil.
import Link from "next/link";
import { CategoryIcon } from "@/lib/category-icons";
import { mediaSrcSet, mediaUrl } from "@/lib/media";
import type { PublicCategory } from "@/server/catalogue/queries";
import { CategoryTilesToggle } from "./category-tiles-toggle";

export const INITIAL_CATEGORIES = 4;

/** Largeur affichée d'une tuile : 2 colonnes (mobile), 3 (tablette), 4 (ordinateur, conteneur de 72rem). */
export const CATEGORY_TILE_SIZES = "(min-width: 1152px) 270px, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw";

export function CategoryCover({
  category,
  sizes,
  eager = false,
  className = "",
}: {
  category: Pick<PublicCategory, "icon" | "coverKey" | "coverIsCustom">;
  sizes: string;
  eager?: boolean;
  className?: string;
}) {
  const { coverKey, coverIsCustom, icon } = category;
  const kind = coverKey ? (coverIsCustom ? "custom" : "product") : "icon";
  return (
    <div className={`relative overflow-hidden ${kind === "product" ? "bg-white" : "bg-slate-100"} ${className}`} data-category-cover={kind}>
      {coverKey ? (
        // eslint-disable-next-line @next/next/no-img-element -- fichiers WebP déjà déclinés en plusieurs tailles (srcset)
        <img
          src={mediaUrl(coverKey, coverIsCustom ? 800 : 320)}
          srcSet={mediaSrcSet(coverKey, coverIsCustom ? "category" : "product")}
          sizes={sizes}
          alt=""
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          decoding="async"
          className={`absolute inset-0 size-full transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.04] ${
            coverIsCustom ? "object-cover" : "object-contain p-3"
          }`}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_40%,color-mix(in_oklab,var(--brand)_14%,white),color-mix(in_oklab,var(--brand)_4%,#f8fafc))]">
          <span className="grid size-14 place-items-center rounded-2xl bg-white/90 shadow-sm ring-1 ring-slate-200 sm:size-16">
            <CategoryIcon icon={icon} className="size-7 text-[var(--brand)] sm:size-8" />
          </span>
        </div>
      )}
    </div>
  );
}

/** `eager` : section en haut de l'accueil → images des premières tuiles chargées tout de suite (pas en différé). */
export function CategoryTiles({ categories, eager = false }: { categories: PublicCategory[]; eager?: boolean }) {
  return (
    <CategoryTilesToggle hiddenCount={categories.length - INITIAL_CATEGORIES}>
      {categories.map((c, index) => (
        <li key={c.id} className={index >= INITIAL_CATEGORIES ? "in-data-[expanded=false]:hidden" : undefined}>
          <Link
            href={`/categories/${c.slug}`}
            className="group flex h-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 transition duration-200 hover:shadow-lg hover:ring-slate-300 motion-safe:hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
          >
            <CategoryCover category={c} sizes={CATEGORY_TILE_SIZES} eager={eager && index < INITIAL_CATEGORIES} className="aspect-[4/3] border-b border-slate-100" />
            <span className="flex min-w-0 flex-1 items-start gap-2 p-3">
              <CategoryIcon icon={c.icon} className="mt-0.5 size-4 shrink-0 text-[var(--brand)]" />
              <span className="grid min-w-0">
                <span className="line-clamp-2 font-medium leading-snug text-slate-900 hyphens-auto">{c.name}</span>
                <span className="text-xs text-slate-500">
                  {c.productCount} produit{c.productCount > 1 ? "s" : ""}
                </span>
              </span>
            </span>
          </Link>
        </li>
      ))}
    </CategoryTilesToggle>
  );
}
