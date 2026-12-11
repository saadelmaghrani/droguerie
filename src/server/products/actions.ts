"use server";
// Actions serveur des produits. Points d'entrée publics : chacune commence par requireAdmin().

import { refresh } from "next/cache";
import { invalidateCatalogue } from "@/server/catalogue/cache";
import { z } from "zod";
import { cleanCategoryName } from "@/lib/category-match";
import { parsePriceInput } from "@/lib/price";
import { cleanVariantOption, parseVariantsField } from "@/lib/product-variants";
import { parsePendingRotations } from "@/lib/image-rotation";
import { applyPendingRotations } from "./images-service";
import { isValidSlug, SLUG_MAX_LENGTH, slugify } from "@/lib/slug";
import { isDemoClientStage } from "@/lib/demo-stage";
import { requireAdmin } from "@/server/auth/dal";
import { prisma } from "@/lib/prisma";
import { recordCategoryCorrection } from "@/server/ai/category-corrections";
import {
  createProduct,
  deleteProduct,
  setProductDirectOrder,
  setProductFeatured,
  setProductStatus,
  updateProduct,
  type ProductField,
  type ServiceResult,
} from "./service";

const STATUSES = ["DRAFT", "PUBLISHED", "HIDDEN"] as const;
type Status = (typeof STATUSES)[number];

export type ProductFormValues = {
  name: string;
  slug: string;
  description: string;
  reference: string;
  brand: string;
  categoryId: string;
  status: Status;
  isFeatured: boolean;
  /** Prix tel que saisi (« 49,90 ») ; vide = prix sur demande. */
  price: string;
  /** Afficher le prix sur le site (masqué par défaut). */
  showPrice: boolean;
  /** Commande directe : bouton « Acheter » + formulaire de livraison (désactivé par défaut = WhatsApp seul). */
  directOrderEnabled: boolean;
  /** Libellé de l'option des variantes (« Taille »…), tel que saisi. */
  variantLabel: string;
  /** Variantes telles qu'éditées (JSON de VariantDraft[]) : renvoyées au formulaire en cas d'erreur. */
  variants: string;
};

export type ProductFormState =
  | { ok: true; message: string; id: string; created: boolean; pendingPublish: boolean; createdCategory?: string; submissionId: number }
  | { ok: false; message: string; fieldErrors: Partial<Record<ProductField, string>>; values: ProductFormValues; submissionId: number }
  | undefined;

const optional = (max: number, label: string) =>
  z.string().trim().max(max, `${label} : ${max} caractères maximum.`).transform((v) => v || null);

const formSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]),
  name: z.string().trim().min(2, "Le nom doit contenir au moins 2 caractères.").max(120, "Le nom : 120 caractères maximum."),
  slug: z.string().trim().max(SLUG_MAX_LENGTH, `L'adresse : ${SLUG_MAX_LENGTH} caractères maximum.`),
  description: optional(5000, "Description"),
  reference: optional(50, "Référence"),
  brand: optional(60, "Marque"),
  categoryId: z.union([z.uuid("Choisissez une catégorie."), z.literal("")]),
  status: z.enum(STATUSES, "Statut invalide."),
});

export async function saveProduct(_previous: ProductFormState, formData: FormData): Promise<ProductFormState> {
  await requireAdmin();
  const submissionId = Date.now();
  const text = (key: string, max = 6000) => String(formData.get(key) ?? "").slice(0, max);
  const values: ProductFormValues = {
    name: text("name", 500),
    slug: text("slug", 500),
    description: text("description"),
    reference: text("reference", 200),
    brand: text("brand", 200),
    categoryId: text("categoryId", 100),
    status: (STATUSES as readonly string[]).includes(text("status")) ? (text("status") as Status) : "DRAFT",
    isFeatured: formData.get("isFeatured") === "on",
    price: text("price", 40),
    showPrice: formData.get("showPrice") === "on",
    directOrderEnabled: formData.get("directOrderEnabled") === "on",
    variantLabel: text("variantLabel", 200),
    variants: text("variants", 20000),
  };

  // Nouvelle catégorie proposée par l'IA : seulement à la création, et seulement si aucune catégorie n'est choisie.
  const isCreation = !String(formData.get("id") ?? "");
  const newCategory = isCreation && !values.categoryId ? cleanCategoryName(text("newCategoryName", 200)) : "";

  const parsed = formSchema.safeParse({ id: formData.get("id") ?? "", ...values, status: text("status", 20) });
  const fieldErrors: Partial<Record<ProductField, string>> = {};
  if (!parsed.success) {
    if (parsed.error.issues.some((i) => i.path[0] === "id")) {
      return { ok: false, message: "Requête invalide.", fieldErrors, values, submissionId };
    }
    for (const issue of parsed.error.issues) fieldErrors[issue.path[0] as ProductField] ??= issue.message;
  }
  if (!values.categoryId && !newCategory) fieldErrors.categoryId ??= "Choisissez une catégorie.";
  const price = parsePriceInput(values.price);
  const variants = parseVariantsField(values.variants);
  const variantLabel = cleanVariantOption(values.variantLabel);
  if (!variants.ok) fieldErrors.variants = variants.error;
  else if (!variantLabel.ok) fieldErrors.variants = variantLabel.error;
  // Prix affiché : celui du produit, ou celui de CHAQUE variante (une variante sans prix reprend celui du produit).
  const everyVariantPriced = variants.ok && variants.variants.length > 0 && variants.variants.every((v) => v.price !== null);
  if (!price.ok) fieldErrors.price = price.error;
  else if (values.showPrice && price.value === null && !everyVariantPriced) fieldErrors.price = "Saisissez le prix à afficher, ou décochez « Afficher le prix sur le site ».";
  // Adresse : vide → générée depuis le nom ; sinon elle doit être valide.
  const slug = parsed.success ? parsed.data.slug || slugify(parsed.data.name) : "";
  if (parsed.success && !isValidSlug(slug)) {
    fieldErrors.slug = "Adresse invalide : minuscules, chiffres et tirets uniquement.";
  }
  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return { ok: false, message: "Certains champs sont à corriger.", fieldErrors, values, submissionId };
  }

  const { id, name, description, reference, brand, categoryId, status } = parsed.data;
  const data = {
    name, slug, description, reference, brand, categoryId, status, isFeatured: values.isFeatured,
    price: price.ok ? price.value : null,
    // Sans prix, rien à afficher : l'option reste désactivée.
    showPrice: values.showPrice && price.ok && (price.value !== null || everyVariantPriced),
    directOrderEnabled: values.directOrderEnabled,
    variantLabel: variantLabel.ok ? variantLabel.value : null,
    variants: variants.ok ? variants.variants : [],
  };
  const result = id ? await updateProduct(id, data) : await createProduct(data, newCategory || undefined);

  // Modification : rotations de photos choisies dans le formulaire (aperçu), appliquées aux fichiers MAINTENANT
  // seulement — si l'admin quitte sans enregistrer, rien ne change sur le disque ni sur le site.
  let rotationNote = "";
  if (id && result.ok) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(String(formData.get("imageRotations") ?? "").slice(0, 2000) || "null");
    } catch {
      raw = null;
    }
    const { rotated, errors } = await applyPendingRotations(id, parsePendingRotations(raw));
    if (rotated) rotationNote += ` ${rotated > 1 ? `${rotated} photos pivotées` : "Photo pivotée"}.`;
    if (errors.length) rotationNote += ` Rotation non appliquée (${errors.join(" ; ")}).`;
  }

  if (!result.ok) {
    return {
      ok: false,
      message: result.message,
      fieldErrors: result.field ? { [result.field]: result.message } : {},
      values,
      submissionId,
    };
  }
  // Création : catégorie proposée par l'IA NON retenue par le magasin → correction mémorisée (apprentissage de l'IA).
  if (!id && result.id) await rememberAiCategoryCorrection(text("aiCategorySuggestion", 60), result.id, name, result.createdCategory ? null : categoryId);
  // Catégorie créée automatiquement avec ce produit : AUCUNE image générée (image_key reste vide) ; le magasin
  // l'ajoute lui-même plus tard (Catégories › Modifier). En attendant : photo d'un produit, sinon pictogramme.
  refresh();
  invalidateCatalogue();
  return {
    ok: true,
    message: result.message + rotationNote,
    id: result.id!,
    created: !id,
    pendingPublish: result.pendingPublish ?? false,
    createdCategory: result.ok ? result.createdCategory : undefined,
    submissionId,
  };
}

/**
 * `suggestion` : catégorie proposée par l'IA (identifiant, « new » pour une nouvelle catégorie, vide sans proposition).
 * `finalCategoryId` : catégorie existante retenue ; null si la nouvelle catégorie proposée a été créée (proposition suivie).
 * Au mieux : un échec est journalisé, il ne remet pas en cause la création du produit.
 */
async function rememberAiCategoryCorrection(suggestion: string, productId: string, productName: string, finalCategoryId: string | null) {
  if (!finalCategoryId || !suggestion || suggestion === finalCategoryId) return;
  const previous = z.uuid().safeParse(suggestion).success ? suggestion : suggestion === "new" ? null : undefined;
  if (previous === undefined) return; // valeur inattendue : ignorée
  try {
    await recordCategoryCorrection(prisma, { productId, productName, categoryId: finalCategoryId, previousCategoryId: previous, source: "AI_SUGGESTION" });
  } catch (error) {
    console.error("[IA] correction de catégorie non mémorisée :", error);
  }
}

async function runRowAction(id: unknown, operation: (id: string) => Promise<ServiceResult>): Promise<ServiceResult> {
  await requireAdmin();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Requête invalide." };
  const result = await operation(parsed.data);
  if (result.ok) {
    refresh();
    invalidateCatalogue();
  }
  return result;
}

export async function changeProductStatus(id: string, status: Status): Promise<ServiceResult> {
  return runRowAction(id, async (validId) => {
    const parsed = z.enum(STATUSES).safeParse(status);
    if (!parsed.success) return { ok: false, message: "Statut invalide." };
    return setProductStatus(validId, parsed.data);
  });
}

export async function toggleProductFeatured(id: string, isFeatured: boolean): Promise<ServiceResult> {
  return runRowAction(id, (validId) => setProductFeatured(validId, Boolean(isFeatured)));
}

/** Action rapide de la liste : active / désactive la commande directe d'un seul produit. */
export async function toggleProductDirectOrder(id: string, enabled: boolean): Promise<ServiceResult> {
  if (isDemoClientStage()) return { ok: false, message: "Commande directe indisponible pour le moment." };
  return runRowAction(id, (validId) => setProductDirectOrder(validId, Boolean(enabled)));
}

export async function removeProduct(id: string): Promise<ServiceResult> {
  return runRowAction(id, deleteProduct);
}
