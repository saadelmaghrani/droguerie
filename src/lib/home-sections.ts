// Sections de la page d'accueil sous la bannière : identifiants, libellés et ordre d'affichage.
// Logique pure (admin + site), testée par home-sections.test.ts.

export const HOME_SECTIONS = ["categories", "featured", "newArrivals"] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

export const HOME_SECTION_INFO: Record<HomeSection, { label: string; hint: string }> = {
  categories: { label: "Catégories", hint: "Les catégories visibles qui contiennent des produits publiés, dans l'ordre choisi." },
  featured: { label: "Produits mis en avant", hint: "Les produits cochés « mis en avant » dans leur fiche." },
  newArrivals: { label: "Nouveautés", hint: "Les 8 derniers produits publiés, automatiquement." },
};

/**
 * Ordre valide et complet à partir d'une valeur quelconque (base, formulaire « a,b,c ») :
 * identifiants inconnus et doublons retirés, sections manquantes ajoutées à la fin dans l'ordre par défaut.
 */
export function normalizeHomeOrder(raw: unknown): HomeSection[] {
  const items = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  const order: HomeSection[] = [];
  for (const item of items) {
    const id = String(item).trim() as HomeSection;
    if ((HOME_SECTIONS as readonly string[]).includes(id) && !order.includes(id)) order.push(id);
  }
  for (const id of HOME_SECTIONS) if (!order.includes(id)) order.push(id);
  return order;
}

/** Monte (-1) ou descend (+1) une section d'un cran ; sans effet aux extrémités. */
export function moveHomeSection(order: readonly HomeSection[], id: HomeSection, step: -1 | 1): HomeSection[] {
  const index = order.indexOf(id);
  const target = index + step;
  if (index === -1 || target < 0 || target >= order.length) return [...order];
  const next = [...order];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}
