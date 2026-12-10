"use server";
// Actions serveur de l'IA. Points d'entrée publics : requireAdmin() en premier.
// La clé OpenAI reste sur le serveur : le navigateur ne reçoit que les résultats ou un message d'erreur.
//
// L'IA n'est proposée QUE sur la page « Nouveau produit » (bouton « Générer avec l'IA »).

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/dal";
import { invalidateCatalogue } from "@/server/catalogue/cache";
import { readReferenceImage, readUploadedFile } from "@/server/media/images";
import { MAX_AI_PHOTOS, MAX_AI_REFERENCE_BYTES, parseDraftOptions } from "@/lib/ai-costs";
import { attachDraftToProduct, createProductDraft, discardDraft, type DraftResult, type ReferencePhoto } from "./draft-service";
import { DRAFT_SLOTS, MAX_PRODUCT_PHOTOS, UPLOAD_ITEM } from "./draft-order";
import { isAiFeatureEnabled } from "./client";
import { cleanNotes } from "./product-text-prompt";

const uuid = z.uuid();

/**
 * Un seul clic : fond blanc + nom/description (+ 1 ou 2 photos IA si demandées). Rien n'est
 * enregistré sur un produit. `file` : photo principale (traitée) ; `references` : jusqu'à 3 autres photos du même
 * produit (dos, étiquette, détail), lues par l'IA en mémoire seulement.
 */
export async function generateProductDraftAction(formData: FormData): Promise<DraftResult> {
  const admin = await requireAdmin();
  if (!(await isAiFeatureEnabled())) {
    console.warn("[IA] Génération demandée alors que l'assistant est désactivé (Paramètres › Assistant IA).");
    return { ok: false, message: "L'assistant IA est désactivé. Vous pouvez remplir la fiche manuellement." };
  }
  if (!(formData instanceof FormData)) return { ok: false, message: "Requête invalide." };
  const upload = readUploadedFile(formData.get("file"));
  if (!upload.ok) return { ok: false, message: upload.error };
  const referenceFiles = formData.getAll("references");
  if (referenceFiles.length > MAX_AI_PHOTOS - 1) return { ok: false, message: `${MAX_AI_PHOTOS} photos au maximum.` };
  // Photos de référence lues EN PARALLÈLE ; la 1re refusée (dans l'ordre) est signalée.
  const read = await Promise.all(
    referenceFiles.map(async (value, index): Promise<{ ok: true; photo: ReferencePhoto } | { ok: false; message: string }> => {
      const label = `Photo ${index + 2}`;
      const ref = readUploadedFile(value);
      if (!ref.ok) return { ok: false, message: `${label} : ${ref.error}` };
      if (ref.file.size > MAX_AI_REFERENCE_BYTES) return { ok: false, message: `${label} : fichier trop lourd (4 Mo maximum).` };
      const image = await readReferenceImage(ref.file);
      return image.ok ? { ok: true, photo: { png: image.png, webp: image.webp } } : { ok: false, message: `${label} : ${image.error}` };
    }),
  );
  const refused = read.find((r) => !r.ok);
  if (refused && !refused.ok) return { ok: false, message: refused.message };
  const references: ReferencePhoto[] = read.flatMap((r) => (r.ok ? [r.photo] : []));
  const name = String(formData.get("name") ?? "").slice(0, 120);
  const categoryId = String(formData.get("categoryId") ?? "");
  const category = uuid.safeParse(categoryId).success
    ? await prisma.category.findUnique({ where: { id: categoryId }, select: { name: true } })
    : null;
  // Photos IA (payantes) : seulement si demandées explicitement ; fond toujours blanc pur #FFFFFF.
  const options = parseDraftOptions(formData.get("extraCount"));
  if (!options) return { ok: false, message: "Choix de photos invalide." };
  const notes = cleanNotes(String(formData.get("notes") ?? ""));
  return createProductDraft(
    upload.file,
    references,
    { name, description: "", brand: "", reference: "", categoryName: category?.name ?? "", notes },
    admin.id,
    options,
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
