// Règles métier des produits (sans authentification : appelé par actions.ts,
// qui vérifie l'admin AVANT d'appeler ces fonctions).
import "server-only";

import { Prisma, type ProductStatus } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { VariantInput } from "@/lib/product-variants";
import { publishBlockedReason } from "@/lib/product-visibility";
import { slugify } from "@/lib/slug";
import { findOrCreateCategory } from "@/server/categories/service";
import { recordCategoryCorrection } from "@/server/ai/category-corrections";
import { removeProductBanners } from "@/server/media/product-banner";
import { deleteImageFiles } from "@/server/media/images";
import { productImageKeys } from "./images-service";

export const PRODUCTS_PAGE_SIZE = 20;

export type ProductField = "name" | "slug" | "description" | "reference" | "brand" | "categoryId" | "status" | "price" | "variants";
export type ServiceResult =
  | { ok: true; message: string; id?: string; pendingPublish?: boolean; /** Catégorie créée automatiquement pour ce produit. */ createdCategory?: string }
  | { ok: false; message: string; field?: ProductField };

export type ProductListRow = {
  id: string;
  name: string;
  slug: string;
  reference: string | null;
  brand: string | null;
  status: ProductStatus;
  isFeatured: boolean;
  /** Prix (admin uniquement) et son affichage sur le site. */
  price: number | null;
  showPrice: boolean;
  directOrderEnabled: boolean;
  category: { id: string; name: string; isActive: boolean };
  imageCount: number;
  /** Clé de la photo principale (vignette), ou null. */
  primaryImageKey: string | null;
  updatedAt: string;
  /** Date déjà formatée (serveur) : Node et Chrome n'ont pas les mêmes règles horaires pour le Maroc,
   *  formater dans le navigateur donnait parfois un autre jour → erreur d'hydratation. */
  updatedAtLabel: string;
};


const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Casablanca" });

export type ProductListQuery = {
  q: string;
  categoryId: string | null;
  status: ProductStatus | null;
  /** true : seulement les produits sans photo principale. */
  withoutPhoto?: boolean;
  page: number;
};

export type ProductInput = {
  name: string;
  slug: string;
  description: string | null;
  reference: string | null;
  brand: string | null;
  categoryId: string;
  status: ProductStatus;
  isFeatured: boolean;
  /** Prix en DH (null = sur demande) ; affiché sur le site seulement si showPrice. */
  price: number | null;
  showPrice: boolean;
  /** Bouton « Acheter » (formulaire de livraison) en plus de WhatsApp. */
  directOrderEnabled: boolean;
  /** Variantes / tailles (facultatives), dans l'ordre affiché ; libellé commun de l'option (null = « Taille »). */
  variantLabel: string | null;
  variants: VariantInput[];
};

const NOT_FOUND: ServiceResult = { ok: false, message: "Ce produit n'existe plus (il a peut-être été supprimé)." };

function prismaCode(error: unknown): string | undefined {
  return error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
}

/**
 * Liste paginée avec recherche et filtres.
 * Recherche = plein texte français (index products_search_fts_idx)
 *          OU tolérance aux fautes sur le nom (index products_name_trgm_idx, opérateur <%)
 *          OU début de référence.
 * Les expressions SQL doivent rester identiques à celles des index (voir docs/database.md).
 */
export async function listProducts(query: ProductListQuery): Promise<{
  rows: ProductListRow[];
  total: number;
  page: number;
  pageCount: number;
}> {
  const q = query.q.trim().slice(0, 100);
  const qNormalized = q.toLowerCase();
  const offset = (query.page - 1) * PRODUCTS_PAGE_SIZE;

  const document = Prisma.sql`public.product_search_document(p.name, p.brand, p.reference, p.description)`;
  const tsQuery = Prisma.sql`websearch_to_tsquery('pg_catalog.french'::regconfig, public.immutable_unaccent(${q}))`;
  const nameNormalized = Prisma.sql`public.immutable_unaccent(lower(p.name))`;

  const conditions: Prisma.Sql[] = [];
  if (query.categoryId) conditions.push(Prisma.sql`p.category_id = ${query.categoryId}::uuid`);
  if (query.status) conditions.push(Prisma.sql`p.status = ${query.status}::product_status`);
  if (query.withoutPhoto) conditions.push(Prisma.sql`NOT EXISTS (SELECT 1 FROM product_images i WHERE i.product_id = p.id AND i.position = 0)`);
  if (q) {
    conditions.push(Prisma.sql`(
      ${document} @@ ${tsQuery}
      OR public.immutable_unaccent(${qNormalized}) <% ${nameNormalized}
      OR lower(p.reference) LIKE ${qNormalized.replace(/[\\%_]/g, "\\$&") + "%"}
    )`);
  }
  const where = conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
  const orderBy = q
    ? Prisma.sql`ORDER BY ts_rank(${document}, ${tsQuery}) + word_similarity(public.immutable_unaccent(${qNormalized}), ${nameNormalized}) DESC, p.updated_at DESC`
    : Prisma.sql`ORDER BY p.updated_at DESC`;

  const matches = await prisma.$queryRaw<{ id: string; total: bigint }[]>`
    SELECT p.id, count(*) OVER () AS total
    FROM products p
    ${where}
    ${orderBy}
    LIMIT ${PRODUCTS_PAGE_SIZE} OFFSET ${offset}
  `;

  const total = matches.length ? Number(matches[0]!.total) : await countProducts(where);
  const pageCount = Math.max(1, Math.ceil(total / PRODUCTS_PAGE_SIZE));
  const ids = matches.map((m) => m.id);
  const products = ids.length
    ? await prisma.product.findMany({
        where: { id: { in: ids } },
        // Colonnes affichées seulement (pas la description, texte potentiellement long).
        select: {
          id: true, name: true, slug: true, reference: true, brand: true, status: true, isFeatured: true,
          price: true, showPrice: true, directOrderEnabled: true, updatedAt: true,
          category: { select: { id: true, name: true, isActive: true } },
          _count: { select: { images: true } },
          images: { where: { position: 0 }, select: { storageKey: true } },
        },
      })
    : [];
  const byId = new Map(products.map((p) => [p.id, p]));

  return {
    rows: ids.flatMap((id) => {
      const p = byId.get(id);
      if (!p) return [];
      return [{
        id: p.id,
        name: p.name,
        slug: p.slug,
        reference: p.reference,
        brand: p.brand,
        status: p.status,
        isFeatured: p.isFeatured,
        price: p.price === null ? null : Number(p.price),
        showPrice: p.showPrice,
        directOrderEnabled: p.directOrderEnabled,
        category: p.category,
        imageCount: p._count.images,
        primaryImageKey: p.images[0]?.storageKey ?? null,
        updatedAt: p.updatedAt.toISOString(),
        updatedAtLabel: dayFormat.format(p.updatedAt),
      }];
    }),
    total,
    page: query.page,
    pageCount,
  };
}

/** Utilisé quand la page demandée est au-delà des résultats (OFFSET trop grand). */
async function countProducts(where: Prisma.Sql): Promise<number> {
  const [row] = await prisma.$queryRaw<{ total: bigint }[]>`SELECT count(*) AS total FROM products p ${where}`;
  return Number(row?.total ?? 0);
}

export async function listCategoryOptions() {
  return prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, isActive: true },
  });
}

export async function getProduct(id: string) {
  return prisma.product.findUnique({
    where: { id },
    include: {
      _count: { select: { images: true } },
      images: {
        orderBy: { position: "asc" },
        select: { id: true, position: true, storageKey: true, width: true, height: true, source: true, originalStorageKey: true },
      },
      variants: { orderBy: { sortOrder: "asc" }, select: { id: true, label: true, price: true, inStock: true } },
    },
  });
}

/** Adresse libre : base, puis base-2, base-3… (excludeId : le produit modifié). */
async function availableSlug(base: string, excludeId?: string): Promise<string> {
  const root = base.slice(0, 74).replace(/-+$/, "") || "produit";
  const taken = new Set(
    (
      await prisma.product.findMany({
        where: { slug: { startsWith: root }, ...(excludeId ? { id: { not: excludeId } } : {}) },
        select: { slug: true },
      })
    ).map((p) => p.slug),
  );
  if (!taken.has(root)) return root;
  for (let n = 2; ; n++) if (!taken.has(`${root}-${n}`)) return `${root}-${n}`;
}

/** newCategory : nom d'une catégorie à créer (proposée par l'IA) → pas de catégorie existante à vérifier. */
async function validate(data: ProductInput, excludeId?: string, newCategory?: string): Promise<ServiceResult | null> {
  const notSelf = excludeId ? { id: { not: excludeId } } : {};
  const [category, sameReference] = await Promise.all([
    newCategory ? Promise.resolve({ id: "" }) : prisma.category.findUnique({ where: { id: data.categoryId }, select: { id: true } }),
    data.reference
      ? prisma.product.findFirst({
          where: { reference: { equals: data.reference, mode: "insensitive" }, ...notSelf },
          select: { name: true },
        })
      : Promise.resolve(null),
  ]);
  if (!category) return { ok: false, message: "Cette catégorie n'existe plus. Choisissez-en une autre.", field: "categoryId" };
  if (sameReference) {
    return { ok: false, message: `Cette référence est déjà utilisée par « ${sameReference.name} ».`, field: "reference" };
  }
  return null;
}

/**
 * Variantes enregistrées = liste du formulaire : les absentes sont supprimées, les existantes (même id, même produit)
 * mises à jour, les nouvelles créées ; ordre = position dans la liste.
 */
async function syncVariants(tx: Prisma.TransactionClient, productId: string, variants: VariantInput[]): Promise<void> {
  const existing = new Set((await tx.productVariant.findMany({ where: { productId }, select: { id: true } })).map((v) => v.id));
  const kept = variants.filter((v) => v.id && existing.has(v.id)).map((v) => v.id!);
  await tx.productVariant.deleteMany({ where: { productId, id: { notIn: kept } } });
  for (const [sortOrder, v] of variants.entries()) {
    const data = { label: v.label, price: v.price, inStock: v.inStock, sortOrder };
    if (v.id && existing.has(v.id)) await tx.productVariant.update({ where: { id: v.id }, data });
    else await tx.productVariant.create({ data: { ...data, productId } });
  }
}

function uniqueViolation(error: unknown): ServiceResult | null {
  if (prismaCode(error) !== "P2002") return null;
  return { ok: false, message: "Cette adresse ou cette référence vient d'être utilisée par un autre produit. Réessayez." };
}

/**
 * @param newCategory nom d'une nouvelle catégorie proposée par l'IA (data.categoryId ignoré) : une catégorie
 *   équivalente existante est réutilisée, sinon elle est créée — dans la MÊME transaction que le produit.
 */
export async function createProduct(data: ProductInput, newCategory?: string): Promise<ServiceResult> {
  const invalid = await validate(data, undefined, newCategory);
  if (invalid) return invalid;
  try {
    // À la création, une adresse déjà prise reçoit automatiquement un suffixe (-2, -3…).
    const slug = await availableSlug(data.slug || slugify(data.name));
    // Photo obligatoire pour publier : un nouveau produit n'a pas encore de photo (elles sont envoyées
    // juste après la création). Il est donc créé en brouillon, puis publié une fois la photo ajoutée.
    const pendingPublish = data.status === "PUBLISHED";
    const { product, category } = await prisma.$transaction(async (tx) => {
      const category = newCategory ? await findOrCreateCategory(tx, newCategory) : null;
      if (newCategory && !category) return { product: null, category: null };
      const { variants, ...fields } = data;
      const product = await tx.product.create({
        data: {
          ...fields,
          categoryId: category?.id ?? data.categoryId,
          slug,
          status: pendingPublish ? "DRAFT" : data.status,
          publishedAt: null,
          variants: { create: variants.map((v, sortOrder) => ({ label: v.label, price: v.price, inStock: v.inStock, sortOrder })) },
        },
      });
      return { product, category };
    });
    if (!product) return { ok: false, message: "Choisissez une catégorie.", field: "categoryId" };
    return {
      ok: true,
      message: `Produit « ${product.name} » créé.`,
      id: product.id,
      pendingPublish,
      createdCategory: category?.created ? category.name : undefined,
    };
  } catch (error) {
    const duplicate = uniqueViolation(error);
    if (duplicate) return duplicate;
    throw error;
  }
}

export async function updateProduct(id: string, data: ProductInput): Promise<ServiceResult> {
  const invalid = await validate(data, id);
  if (invalid) return invalid;
  const current = await prisma.product.findUnique({
    where: { id },
    select: { publishedAt: true, status: true, categoryId: true, _count: { select: { images: { where: { position: 0 } } } } },
  });
  if (!current) return NOT_FOUND;
  const blocked = publishBlockedReason({ currentStatus: current.status, nextStatus: data.status, hasPhoto: current._count.images > 0 });
  if (blocked) return { ok: false, message: blocked, field: "status" };
  // À la modification, l'adresse est choisie explicitement : un doublon est une erreur.
  const slugOwner = await prisma.product.findFirst({ where: { slug: data.slug, id: { not: id } }, select: { name: true } });
  if (slugOwner) return { ok: false, message: `Cette adresse est déjà utilisée par « ${slugOwner.name} ».`, field: "slug" };
  try {
    const { variants, ...fields } = data;
    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          ...fields,
          // Date de première publication : conservée ensuite (ordre des « Nouveautés »).
          publishedAt: current.publishedAt ?? (data.status === "PUBLISHED" ? new Date() : null),
        },
      });
      await syncVariants(tx, id, variants);
      // Catégorie changée par le magasin : correction mémorisée pour l'IA (apprentissage, category-corrections.ts).
      await recordCategoryCorrection(tx, { productId: id, productName: data.name, categoryId: data.categoryId, previousCategoryId: current.categoryId, source: "EDIT" });
    });
    return { ok: true, message: `Produit « ${data.name} » enregistré.`, id };
  } catch (error) {
    if (prismaCode(error) === "P2025") return NOT_FOUND;
    const duplicate = uniqueViolation(error);
    if (duplicate) return duplicate;
    throw error;
  }
}

const STATUS_MESSAGES: Record<ProductStatus, string> = {
  PUBLISHED: "est maintenant visible sur le site",
  DRAFT: "est repassé en brouillon",
  HIDDEN: "est masqué du site",
};

export async function setProductStatus(id: string, status: ProductStatus): Promise<ServiceResult> {
  const current = await prisma.product.findUnique({
    where: { id },
    select: { name: true, publishedAt: true, status: true, _count: { select: { images: { where: { position: 0 } } } } },
  });
  if (!current) return NOT_FOUND;
  const blocked = publishBlockedReason({ currentStatus: current.status, nextStatus: status, hasPhoto: current._count.images > 0 });
  if (blocked) return { ok: false, message: `« ${current.name} » : ${blocked.charAt(0).toLowerCase()}${blocked.slice(1)}` };
  await prisma.product.update({
    where: { id },
    data: { status, publishedAt: current.publishedAt ?? (status === "PUBLISHED" ? new Date() : null) },
  });
  return { ok: true, message: `« ${current.name} » ${STATUS_MESSAGES[status]}.` };
}

export async function setProductFeatured(id: string, isFeatured: boolean): Promise<ServiceResult> {
  try {
    const product = await prisma.product.update({ where: { id }, data: { isFeatured } });
    return {
      ok: true,
      message: isFeatured ? `« ${product.name} » est ajouté aux produits plus vendus.` : `« ${product.name} » est retiré des produits plus vendus.`,
    };
  } catch (error) {
    if (prismaCode(error) === "P2025") return NOT_FOUND;
    throw error;
  }
}

export async function setProductDirectOrder(id: string, directOrderEnabled: boolean): Promise<ServiceResult> {
  try {
    const product = await prisma.product.update({ where: { id }, data: { directOrderEnabled } });
    return {
      ok: true,
      message: directOrderEnabled
        ? `Commande directe activée pour « ${product.name} » : bouton « Acheter » sur sa fiche.`
        : `Commande directe désactivée pour « ${product.name} » : contact WhatsApp uniquement.`,
    };
  } catch (error) {
    if (prismaCode(error) === "P2025") return NOT_FOUND;
    throw error;
  }
}

export async function deleteProduct(id: string): Promise<ServiceResult> {
  try {
    // Les lignes photos sont supprimées avec le produit (ON DELETE CASCADE) ; les statistiques
    // sont conservées sans lien (ON DELETE SET NULL). Les FICHIERS sont supprimés ensuite,
    // une fois la suppression en base confirmée.
    const keys = await productImageKeys(id);
    const product = await prisma.product.delete({ where: { id } });
    await Promise.all([...keys.map((key) => deleteImageFiles(key, "product")), removeProductBanners(keys)]);
    return { ok: true, message: `Produit « ${product.name} » supprimé.` };
  } catch (error) {
    if (prismaCode(error) === "P2025") return NOT_FOUND;
    throw error;
  }
}
