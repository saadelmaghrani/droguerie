// Images de catégorie générées par l'IA pour les catégories qui n'en ont PAS encore (style studio commun).
//
//   npm run categories:images              → génère les images manquantes (une à une)
//   npm run categories:images -- --dry-run → liste seulement les catégories concernées (aucun appel, aucun coût)
//   npm run categories:images -- --limit 1 → seulement la première (pour juger le rendu avant de tout générer)
//
// Garde-fous identiques à l'admin : assistant IA activé (Paramètres › Assistant IA), clé OpenAI, plafond mensuel
// du site (AI_MONTHLY_BUDGET_USD). Une catégorie qui a déjà une image n'est jamais modifiée.
// Coût indicatif : ≈ 0,03 à 0,10 $ par catégorie. Voir docs/categories.md › « Image de la catégorie ».
import { prisma } from "@/lib/prisma";
import { AiError } from "@/server/ai/errors";
import { autoGenerateCategoryImage, AiPausedError } from "@/server/categories/image-ai";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const limitArg = process.argv.indexOf("--limit");
  const limit = limitArg > 0 ? Number.parseInt(process.argv[limitArg + 1] ?? "", 10) : undefined;
  const missing = await prisma.category.findMany({
    where: { imageKey: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true },
    take: limit && limit > 0 ? limit : undefined,
  });
  if (!missing.length) return console.log("Toutes les catégories ont déjà une image.");
  console.log(`${missing.length} catégorie(s) sans image : ${missing.map((c) => c.name).join(", ")}`);
  if (dryRun) return;

  let generated = 0;
  for (const category of missing) {
    const started = Date.now();
    try {
      const result = await autoGenerateCategoryImage(category.id);
      if (result.status === "generated") generated++;
      console.log(`${result.status === "generated" ? "✔" : "–"} ${category.name}${result.status === "skipped" ? ` (ignorée : ${result.reason})` : ""} — ${Math.round((Date.now() - started) / 1000)} s`);
    } catch (error) {
      // IA en pause, clé, plafond : inutile de continuer.
      if (error instanceof AiPausedError || (error instanceof AiError && ["not_configured", "malformed_key", "key_unreadable", "invalid_key", "expired_key", "billing", "spend_limit", "budget"].includes(error.kind))) {
        console.error(`✘ ${category.name} : ${error.message}`);
        break;
      }
      console.error(`✘ ${category.name} : ${error instanceof Error ? error.message : error}`);
    }
  }
  console.log(`\n${generated} image(s) générée(s). Le site public se met à jour après la prochaine modification dans l'admin ou un redémarrage.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
