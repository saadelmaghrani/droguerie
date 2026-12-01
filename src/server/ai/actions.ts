"use server";
// Actions serveur de l'IA. Points d'entrée publics : requireAdmin() en premier.
// La clé OpenAI reste sur le serveur : le navigateur ne reçoit que les résultats ou un message d'erreur.
//
// L'IA n'est proposée QUE sur la page « Nouveau produit » (bouton « Générer avec l'IA »).

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/dal";
import { invalidateCatalogue } from "@/server/catalogue/cache";
import { readUploadedFile } from "@/server/media/images";
import { attachDraftToProduct, createProductDraft, discardDraft, type DraftResult } from "./draft-service";
import { DRAFT_SLOTS, MAX_PRODUCT_PHOTOS, UPLOAD_ITEM } from "./draft-order";
import { isAiFeatureEnabled } from "./client";
import { cleanNotes } from "./product-text-prompt";

const uuid = z.uuid();
const draftOptionsSchema = z.object({
  extraCount: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  extraKind: z.enum(["montage", "ai"]),
  sceneBackground: z.enum(["white", "scene"]),
});

/** Un seul clic : fond blanc + 2 montages locaux + nom/description (+ 2 mises en scène IA si demandées). Rien n'est enregistré sur un produit. */
export async function generateProductDraftAction(formData: FormData): Promise<DraftResult> {
  const admin = await requireAdmin();
  if (!(await isAiFeatureEnabled())) {
    console.warn("[IA] Génération demandée alors que l'assistant est désactivé (Paramètres › Assistant IA).");
    return { ok: false, message: "L'assistant IA est désactivé. Vous pouvez remplir la fiche manuellement." };
  }
  if (!(formData instanceof FormData)) return { ok: false, message: "Requête invalide." };
  const upload = readUploadedFile(formData.get("file"));
  if (!upload.ok) return { ok: false, message: upload.error };
  const name = String(formData.get("name") ?? "").slice(0, 120);
  const categoryId = String(formData.get("categoryId") ?? "");
  const category = uuid.safeParse(categoryId).success
    ? await prisma.category.findUnique({ where: { id: categoryId }, select: { name: true } })
    : null;
  const options = draftOptionsSchema.safeParse({
    extraCount: Number(formData.get("extraCount") ?? 2),
    extraKind: formData.get("extraKind") ?? "montage",
    // Fond blanc pur sauf choix explicite « Mise en scène ».
    sceneBackground: formData.get("sceneBackground") === "scene" ? "scene" : "white",
  });
  if (!options.success) return { ok: false, message: "Choix de photos invalide." };
  const notes = cleanNotes(String(formData.get("notes") ?? ""));
  return createProductDraft(
    upload.file,
    { name, description: "", brand: "", reference: "", categoryName: category?.name ?? "", notes },
    admin.id,
    options.data,
  );
}

const choiceSchema = z.object({
  // Photos retenues, dans l'ordre (la 1re = principale) ; nettoyé à nouveau par le service.
  // « upload » : emplacement d'une photo ajoutée à la main (envoyée juste après).
  order: z.array(z.enum([...DRAFT_SLOTS, UPLOAD_ITEM])).min(1).max(MAX_PRODUCT_PHOTOS),
  // Rotations en attente des photos générées (aperçu), appliquées au rattachement.
  rotations: z.partialRecord(z.enum(DRAFT_SLOTS), z.union([z.literal(90), z.literal(180), z.literal(270)])).optional(),
});

/** Après « Créer le produit » : rattache les photos choisies par l'admin. */
export async function attachProductDraftAction(productId: string, draftId: string, choice: z.infer<typeof choiceSchema>) {
  await requireAdmin();
  const parsed = choiceSchema.safeParse(choice);
  if (!uuid.safeParse(productId).success || !uuid.safeParse(draftId).success || !parsed.success) {
    return { ok: false as const, message: "Requête invalide." };
  }
  const result = await attachDraftToProduct(productId, draftId, parsed.data);
  if (result.ok) invalidateCatalogue();
  return result;
}

export async function discardProductDraftAction(draftId: string): Promise<void> {
  await requireAdmin();
  if (uuid.safeParse(draftId).success) await discardDraft(draftId);
}
