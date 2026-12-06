// Image AUTOMATIQUE d'une nouvelle catégorie : générée APRÈS la réponse (after) — la création reste instantanée ;
// l'image apparaît sur le site une fois prête (≈ 30 s à 1 min). IA en pause, non configurée, plafond atteint ou
// erreur : rien de bloquant (journal du serveur), la tuile garde la photo d'un produit, sinon le pictogramme.
import "server-only";

import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { CATALOGUE_TAG } from "@/server/catalogue/cache";
import { AiError } from "@/server/ai/errors";
import { AiPausedError, autoGenerateCategoryImage } from "./image-ai";

export function scheduleCategoryImage(categoryId: string): void {
  after(async () => {
    try {
      const result = await autoGenerateCategoryImage(categoryId);
      if (result.status === "generated") {
        // Hors action serveur (updateTag indisponible) : données périmées immédiatement.
        revalidateTag(CATALOGUE_TAG, { expire: 0 });
        console.info(`[catégories] image générée automatiquement (${categoryId})`);
      }
    } catch (error) {
      // AiError : déjà détaillée dans le journal par generateCategoryImage.
      if (!(error instanceof AiError) && !(error instanceof AiPausedError)) {
        console.error("[catégories] image automatique impossible :", error);
      }
    }
  });
}
