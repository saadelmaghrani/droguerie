// Pictogrammes MAISON des catégories, pour les besoins que la bibliothèque lucide ne couvre pas (droguerie).
// Même format exact que les icônes lucide de la grille : grille 24 × 24, sans remplissage, trait dans la couleur
// du texte (currentColor), extrémités arrondies, épaisseur passée par CategoryIcon (1,75). Testé par
// custom-category-icons.test.ts (attributs identiques à ceux d'une icône lucide).
//
// Ajouter un pictogramme :
//   1. le dessiner ici avec defineCategoryIcon (tracés simples, coordonnées dans 0–24, marge d'environ 2) ;
//   2. l'inscrire dans CATEGORY_ICONS (src/lib/category-icons.tsx) avec une clé NOUVELLE et un libellé français.
//   Ne jamais renommer ni supprimer une clé existante : elle est enregistrée en base (categories.icon).
import type { ReactNode, SVGProps } from "react";

export type CategoryIconProps = { className?: string; strokeWidth?: number | string; "aria-hidden"?: boolean | "true" | "false" };

export function defineCategoryIcon(displayName: string, shapes: ReactNode) {
  function CustomCategoryIcon({ className, strokeWidth = 2, ...rest }: CategoryIconProps & Omit<SVGProps<SVGSVGElement>, "strokeWidth">) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={24}
        height={24}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        {...rest}
      >
        {shapes}
      </svg>
    );
  }
  CustomCategoryIcon.displayName = displayName;
  return CustomCategoryIcon;
}

/** Éponge grattoir vue de trois quarts : bloc, couche abrasive sur le dessus, alvéoles sur la face avant. */
export const Sponge = defineCategoryIcon("Sponge", (
  <>
    <path d="M3 10 7 6h14l-4 4" />
    <path d="M17 10l4-4v8.5l-4 4" />
    <rect x="3" y="10" width="14" height="8.5" rx="1" />
    <path d="M3 13h14" />
    <circle cx="7" cy="15.75" r="1" />
    <circle cx="13" cy="15.75" r="1" />
  </>
));
