// Apprentissage de la catégorisation IA à partir des CORRECTIONS du magasin.
//   1. Enregistrement (recordCategoryCorrection) : à la création, catégorie proposée par l'IA non retenue ; en
//      modification, catégorie changée. Une ligne par correction (nom du produit → catégorie finale, date).
//   2. Lecture (recentCorrections) : corrections récentes, une par produit (même nom → la PLUS RÉCENTE gagne).
//   3. Utilisation (product-text.ts) : listées dans la consigne de l'IA (règle prioritaire) ET appliquées par le serveur
//      quand le nouveau produit ressemble nettement à un produit corrigé (correctionFor) — la dernière correction gagne.
// Supprimer une catégorie supprime ses corrections (cascade) ; supprimer un produit garde la correction (son nom suffit).
import "server-only";

import { prisma } from "@/lib/prisma";
import type { CategoryCorrectionSource, Prisma } from "@/generated/prisma/client";
import { productNameTokens } from "./product-text-prompt";

export type CategoryCorrectionEntry = { productName: string; categoryId: string; at: Date };

/** Corrections citées dans la consigne de l'IA (les plus récentes). */
export const CORRECTIONS_IN_PROMPT = 30;
/** Corrections gardées en base (les plus anciennes au-delà sont supprimées). */
export const CORRECTIONS_KEPT = 500;

/** Clé d'un produit : ses mots significatifs, triés (« Agrafes Uni Guard 131/6 » = « Uni Guard agrafe 131/6 »). */
export function correctionKey(productName: string): string {
  const tokens = productNameTokens(productName);
  return tokens.length ? [...tokens].sort().join(" ") : productName.trim().toLowerCase();
}

/**
 * Correction qui s'applique au nouveau produit, ou null. Ressemblance NETTE seulement (pas une simple famille) :
 *   - mêmes mots significatifs (même produit, autre ordre / pluriel / accents) ;
 *   - ou même 1er mot significatif (le TYPE : « agrafe », « vis », « brosse ») et au moins 2 mots en commun ;
 *   - ou au moins 60 % de mots en commun.
 * `corrections` : de la plus récente à la plus ancienne → à ressemblance égale, la plus récente l'emporte.
 */
export function correctionFor(productName: string, corrections: readonly CategoryCorrectionEntry[]): CategoryCorrectionEntry | null {
  const a = productNameTokens(productName);
  if (a.length === 0) return null;
  let best: { entry: CategoryCorrectionEntry; score: number } | null = null;
  for (const entry of corrections) {
    const b = productNameTokens(entry.productName);
    if (b.length === 0) continue;
    const shared = a.filter((t) => b.includes(t)).length;
    const union = new Set([...a, ...b]).size;
    const jaccard = shared / union;
    const sameType = a[0] === b[0];
    const exact = shared === a.length && shared === b.length;
    if (!(exact || (sameType && shared >= 2) || jaccard >= 0.6)) continue;
    const score = exact ? 2 : jaccard + (sameType ? 0.5 : 0);
    if (!best || score > best.score) best = { entry, score }; // strictement meilleur : à égalité, la plus récente reste
  }
  return best?.entry ?? null;
}

/** Corrections récentes, une par produit (clé de nom) : la plus récente gagne. */
export async function recentCorrections(limit = CORRECTIONS_IN_PROMPT): Promise<CategoryCorrectionEntry[]> {
  const rows = await prisma.categoryCorrection.findMany({
    orderBy: { createdAt: "desc" },
    take: limit * 10,
    select: { productName: true, categoryId: true, createdAt: true },
  });
  const seen = new Set<string>();
  const result: CategoryCorrectionEntry[] = [];
  for (const row of rows) {
    const key = correctionKey(row.productName);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ productName: row.productName, categoryId: row.categoryId, at: row.createdAt });
    if (result.length >= limit) break;
  }
  return result;
}

/**
 * Enregistre une correction (rien si la catégorie n'a pas changé). `db` : client ou transaction en cours.
 * Garde au plus CORRECTIONS_KEPT corrections (les plus anciennes sont supprimées).
 */
export async function recordCategoryCorrection(
  db: Prisma.TransactionClient,
  correction: { productId: string | null; productName: string; categoryId: string; previousCategoryId: string | null; source: CategoryCorrectionSource },
): Promise<boolean> {
  if (!correction.categoryId || correction.categoryId === correction.previousCategoryId) return false;
  await db.categoryCorrection.create({
    data: {
      productId: correction.productId,
      productName: correction.productName.trim().slice(0, 200),
      categoryId: correction.categoryId,
      previousCategoryId: correction.previousCategoryId,
      source: correction.source,
    },
  });
  const oldest = await db.categoryCorrection.findMany({ orderBy: { createdAt: "desc" }, skip: CORRECTIONS_KEPT, take: 1, select: { createdAt: true } });
  if (oldest[0]) await db.categoryCorrection.deleteMany({ where: { createdAt: { lte: oldest[0].createdAt } } });
  return true;
}
