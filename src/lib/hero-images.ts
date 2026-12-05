// Bannière d'accueil : jusqu'à 3 images ordonnées (Paramètres › Bannière).
// BROUILLON côté navigateur (ajout, retrait, ordre) envoyé seulement avec « Enregistrer » :
//  - champ « heroImages » : JSON de la liste finale, dans l'ordre ({ saved: clé } ou { file: "heroFile<n>" }) ;
//  - fichiers « heroFile0 », « heroFile1 »… pour les nouvelles images.
// Le serveur revérifie tout (parseHeroPlan) : 3 images au plus, clés existantes seulement, pas de doublon.
// Rotation sur le site : fondu enchaîné en CSS pur (heroSlides), désactivé si « réduire les animations ».
// Logique pure (navigateur + serveur), testée par hero-images.test.ts.

export const HERO_IMAGES_MAX = 3;
/** Durée d'affichage de chaque image (secondes) dans la rotation de la bannière. */
export const HERO_SLIDE_SECONDS = 6;

export type HeroDraftItem = { id: string; kind: "saved"; key: string } | { id: string; kind: "new"; file: File; previewUrl: string };
export type HeroPlanItem = { saved: string } | { file: FormDataEntryValue | null };

export const heroItemsFromKeys = (keys: string[]): HeroDraftItem[] => keys.map((key) => ({ id: key, kind: "saved", key }));

/** Brouillon différent de la bannière enregistrée (ajout, retrait ou nouvel ordre). */
export function heroDraftDirty(items: HeroDraftItem[], savedKeys: string[]): boolean {
  return items.length !== savedKeys.length || items.some((item, i) => item.kind !== "saved" || item.key !== savedKeys[i]);
}

/** Déplace une image d'un rang (−1 : vers la gauche / avant, +1 : après). Hors limites : liste inchangée. */
export function moveHeroItem<T>(items: T[], index: number, step: -1 | 1): T[] {
  const target = index + step;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

export function appendHeroDraft(data: FormData, items: HeroDraftItem[]): void {
  let n = 0;
  const plan = items.map((item) => {
    if (item.kind === "saved") return { saved: item.key };
    const field = `heroFile${n++}`;
    data.set(field, item.file);
    return { file: field };
  });
  data.set("heroImages", JSON.stringify(plan));
}

/**
 * Liste finale demandée, vérifiée. `null` : champ absent → bannière inchangée.
 * `savedKeys` : images actuellement enregistrées (seules clés réutilisables : on ne peut pas désigner un fichier
 * quelconque du serveur).
 */
export function parseHeroPlan(data: FormData, savedKeys: string[]): { ok: true; plan: HeroPlanItem[] | null } | { ok: false; error: string } {
  const raw = data.get("heroImages");
  if (raw === null) return { ok: true, plan: null };
  let list: unknown;
  try {
    list = JSON.parse(String(raw).slice(0, 2000));
  } catch {
    return { ok: false, error: "Images de la bannière illisibles : rechargez la page." };
  }
  if (!Array.isArray(list)) return { ok: false, error: "Images de la bannière illisibles : rechargez la page." };
  if (list.length > HERO_IMAGES_MAX) return { ok: false, error: `Bannière : ${HERO_IMAGES_MAX} images au maximum.` };
  const plan: HeroPlanItem[] = [];
  const seen = new Set<string>();
  for (const entry of list as Record<string, unknown>[]) {
    if (entry && typeof entry.saved === "string") {
      if (!savedKeys.includes(entry.saved) || seen.has(entry.saved)) {
        return { ok: false, error: "La bannière a été modifiée entre-temps : rechargez la page." };
      }
      seen.add(entry.saved);
      plan.push({ saved: entry.saved });
    } else if (entry && typeof entry.file === "string" && /^heroFile[0-2]$/.test(entry.file)) {
      plan.push({ file: data.get(entry.file) });
    } else {
      return { ok: false, error: "Images de la bannière illisibles : rechargez la page." };
    }
  }
  return { ok: true, plan };
}

/**
 * Rotation de la bannière. La 1re image est le FOND fixe (visible tout de suite, sans JavaScript ni animation) ;
 * les suivantes passent par-dessus en fondu, chacune pendant HERO_SLIDE_SECONDS, puis retour à la 1re.
 * Cycle : n × 6 s ; image i (i ≥ 1) décalée de i × 6 s. Fondu enchaîné sans repasser par la 1re image :
 * une image intermédiaire (« mid ») reste visible sous la suivante pendant son apparition ; la dernière (« last »)
 * s'efface en fondu sur la 1re. Images de clés : globals.css (hero-slide-2-last, hero-slide-3-mid, hero-slide-3-last).
 */
export function heroSlides(keys: string[]): { key: string; animation: string | null }[] {
  const images = keys.slice(0, HERO_IMAGES_MAX);
  const n = images.length;
  const cycle = n * HERO_SLIDE_SECONDS;
  return images.map((key, i) => ({
    key,
    animation: i === 0 ? null : `hero-slide-${n}-${i === n - 1 ? "last" : "mid"} ${cycle}s linear ${i * HERO_SLIDE_SECONDS}s infinite both`,
  }));
}
