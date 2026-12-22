// Lectures du SITE PUBLIC, mises en cache ("use cache") et invalidées par invalidateCatalogue().
//
// Règle de visibilité (validée le 21/11/2026), appliquée dans CHAQUE requête :
//   produit visible ⇔ statut « Publié » ET catégorie visible (is_active).
// Prix : envoyé au site UNIQUEMENT via publicPrice() (affiché ET renseigné), sinon null — la valeur
// d'un prix masqué ne sort jamais d'ici (ni HTML, ni données React envoyées au navigateur).
// Aucune donnée d'administration (brouillons, références internes…) ne sort d'ici.
import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { cardPrice, variantPublicPrice } from "@/lib/product-variants";
import { publicVariants } from "@/server/products/preview";
import { categoryIconKey, type IconKey } from "@/lib/category-icons";
import { DEFAULT_PRIMARY_COLOR } from "@/lib/color";
import { isDemoClientStage } from "@/lib/demo-stage";
import { normalizeHomeOrder, type HomeSection } from "@/lib/home-sections";
import { activePixelIds, normalizePixelList } from "@/lib/meta-pixel";
import { prisma } from "@/lib/prisma";
import { publicPrice } from "@/lib/price";
import { pickWhatsappPhone } from "@/lib/product-visibility";
import type { ProductDetailData } from "@/server/products/preview";
import type { SocialLinks } from "@/server/settings/service";
import { CATALOGUE_TAG } from "./cache";

export const CATALOGUE_PAGE_SIZE = 24;

function cached() {
  cacheTag(CATALOGUE_TAG);
  cacheLife("max"); // pas d'expiration par le temps : invalidé à chaque modification dans l'admin
}

/* ───────────────────────────── Paramètres du magasin ───────────────────────────── */

export type PublicSettings = {
  storeName: string;
  primaryColor: string;
  logoKey: string | null;
  /** Favicon choisi dans les Paramètres (PNG 32 / 180 / 512) ; null → icône par défaut (/favicon.ico). */
  faviconKey: string | null;
  heroTitle: string | null;
  heroSubtitle: string | null;
  heroCtaLabel: string | null;
  /** Images de la bannière, dans l'ordre (0 à 3). */
  heroImageKeys: string[];
  phone: string | null;
  email: string | null;
  /** Adresse du magasin (lignes séparées par \n) ; null → masquée dans le pied de page. */
  address: string | null;
  /** Lien Google Maps de l'adresse (validé à l'enregistrement) ; null → adresse non cliquable. */
  mapsUrl: string | null;
  /** Horaires d'ouverture (texte, une ligne par plage) ; null → bloc masqué dans le pied de page. */
  openingHours: string | null;
  socialLinks: SocialLinks;
  seoTitle: string | null;
  seoDescription: string | null;
  /** Modèle du message WhatsApp des fiches produit (null = message par défaut). */
  whatsappMessageTemplate: string | null;
  showFeatured: boolean;
  showNewArrivals: boolean;
  showCategories: boolean;
  /** Ordre des sections sous la bannière (Paramètres › Page d'accueil). */
  homeSectionsOrder: HomeSection[];
  /** Numéro WhatsApp par défaut (contact général), ou null. */
  defaultWhatsapp: string | null;
  /** Pixels Meta à charger (interrupteur activé, Pixels actifs et valides) ; vide → aucun script. */
  metaPixelIds: string[];
};

export async function getPublicSettings(): Promise<PublicSettings> {
  "use cache";
  cached();
  const [row, whatsapp] = await Promise.all([
    prisma.storeSettings.findUnique({ where: { id: 1 } }),
    prisma.whatsappNumber.findFirst({ where: { isDefault: true, isActive: true }, select: { phone: true } }),
  ]);
  const social = (row?.socialLinks ?? {}) as SocialLinks;
  return {
    storeName: row?.storeName ?? "Droguerie",
    primaryColor: row?.primaryColor ?? DEFAULT_PRIMARY_COLOR,
    logoKey: row?.logoKey ?? null,
    faviconKey: row?.faviconKey ?? null,
    heroTitle: row?.heroTitle ?? null,
    heroSubtitle: row?.heroSubtitle ?? null,
    heroCtaLabel: row?.heroCtaLabel ?? null,
    heroImageKeys: row?.heroImageKeys ?? [],
    phone: row?.phone ?? null,
    email: row?.email ?? null,
    address: row?.address?.trim() || null,
    mapsUrl: row?.mapsUrl?.trim() || null,
    openingHours: row?.openingHours?.trim() || null,
    socialLinks: { facebook: social.facebook, instagram: social.instagram, tiktok: social.tiktok },
    seoTitle: row?.seoTitle ?? null,
    seoDescription: row?.seoDescription ?? null,
    whatsappMessageTemplate: row?.whatsappMessageTemplate ?? null,
    showFeatured: row?.showFeatured ?? true,
    showNewArrivals: row?.showNewArrivals ?? true,
    showCategories: row?.showCategories ?? true,
    homeSectionsOrder: normalizeHomeOrder(row?.homeSectionsOrder),
    defaultWhatsapp: whatsapp?.phone ?? null,
    metaPixelIds: activePixelIds(row?.metaPixelEnabled, normalizePixelList(row?.metaPixels)),
  };
}

/* ───────────────────────────── Bandeau d'annonce ───────────────────────────── */

export type PublicAnnouncements = {
  items: { id: string; text: string; linkUrl: string | null }[];
  /** #RRGGBB choisi dans l'admin, ou null = couleur du site (le bandeau reprend alors --brand). */
  bgColor: string | null;
  textColor: string | null;
  /** Secondes entre deux messages ; 0 = manuel. */
  rotationSeconds: number;
};

/** Messages ACTIFS, dans l'ordre, + couleurs et rotation. Liste vide : le bandeau n'est pas affiché. */
export async function getPublicAnnouncements(): Promise<PublicAnnouncements> {
  "use cache";
  cached();
  const [items, row] = await Promise.all([
    prisma.announcement.findMany({ where: { isActive: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, text: true, linkUrl: true } }),
    prisma.storeSettings.findUnique({ where: { id: 1 }, select: { announcementBgColor: true, announcementTextColor: true, announcementRotationSeconds: true } }),
  ]);
  return {
    items,
    bgColor: row?.announcementBgColor ?? null,
    textColor: row?.announcementTextColor ?? null,
    rotationSeconds: row?.announcementRotationSeconds ?? 5,
  };
}

/* ───────────────────────────── Catégories ───────────────────────────── */

export type PublicCategory = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  /** Pictogramme à afficher (choix de l'admin ou suggestion d'après le nom). */
  icon: IconKey;
  productCount: number;
  /** Produits visibles dont le prix est affiché (descriptions Google : « Prix sur demande » sinon). */
  pricedCount: number;
  /**
   * Vignette de la catégorie, par ordre de priorité :
   *   1. image personnalisée choisie dans l'admin (coverIsCustom = true) ;
   *   2. sinon, photo principale d'un produit visible (mis en avant, puis le plus récent) ;
   *   3. sinon null → le site affiche le pictogramme.
   */
  coverKey: string | null;
  coverIsCustom: boolean;
};

/** Catégories visibles contenant au moins un produit visible, dans l'ordre choisi par l'admin. */
export async function getPublicCategories(): Promise<PublicCategory[]> {
  "use cache";
  cached();
  const rows = await prisma.$queryRaw<{ id: string; name: string; slug: string; description: string | null; icon: string | null; product_count: bigint; priced_count: bigint; image_key: string | null; product_cover_key: string | null }[]>`
    SELECT c.id, c.name, c.slug, c.description, c.icon, c.image_key,
      count(p.id) AS product_count,
      -- Prix affiché : celui du produit, ou celui d'au moins une taille (produit à variantes sans prix commun).
      count(p.id) FILTER (WHERE p.show_price AND (p.price > 0
        OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.price > 0))) AS priced_count,
      -- Calculée seulement si la catégorie n'a pas d'image personnalisée.
      CASE WHEN c.image_key IS NULL THEN (SELECT i.storage_key FROM products p2
         JOIN product_images i ON i.product_id = p2.id AND i.position = 0
        WHERE p2.category_id = c.id AND p2.status = 'PUBLISHED'
        ORDER BY p2.is_featured DESC, p2.published_at DESC NULLS LAST
        LIMIT 1) END AS product_cover_key
    FROM categories c
    JOIN products p ON p.category_id = c.id AND p.status = 'PUBLISHED'
    WHERE c.is_active
    GROUP BY c.id
    ORDER BY c.sort_order, c.name
  `;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    icon: categoryIconKey(r.icon, r.name),
    productCount: Number(r.product_count),
    pricedCount: Number(r.priced_count),
    coverKey: r.image_key ?? r.product_cover_key,
    coverIsCustom: r.image_key !== null,
  }));
}

/* ───────────────────────────── Produits (cartes) ───────────────────────────── */

export type ProductCardData = {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  /** Référence du produit (déjà publique : affichée sur la fiche). */
  reference: string | null;
  categoryName: string;
  /** Pictogramme de la catégorie : image par défaut si le produit n'a pas de photo. */
  categoryIcon: IconKey;
  image: { key: string; width: number; height: number } | null;
  /** Prix à afficher (DH), ou null : masqué ou non renseigné → « Prix sur demande ». Avec variantes : le plus bas. */
  price: number | null;
  /** « À partir de » : les variantes n'ont pas toutes le même prix. */
  priceFrom: boolean;
  /** Nombre de variantes (0 = produit simple) et nom de l'option (« Taille » par défaut). */
  variantCount: number;
  variantLabel: string | null;
};

const visibleWhere = { status: "PUBLISHED" as const, category: { isActive: true } };
const cardSelect = {
  id: true,
  name: true,
  slug: true,
  brand: true,
  reference: true,
  price: true,
  showPrice: true,
  variantLabel: true,
  category: { select: { name: true, icon: true } },
  images: { where: { position: 0 }, select: { storageKey: true, width: true, height: true } },
  variants: { select: { price: true, inStock: true } },
} satisfies Prisma.ProductSelect;

type CardRow = Prisma.ProductGetPayload<{ select: typeof cardSelect }>;
function toCard(p: CardRow): ProductCardData {
  const image = p.images[0];
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    brand: p.brand,
    reference: p.reference,
    categoryName: p.category.name,
    categoryIcon: categoryIconKey(p.category.icon, p.category.name),
    image: image ? { key: image.storageKey, width: image.width, height: image.height } : null,
    ...cardPriceOf(p),
    variantCount: p.variants.length,
    variantLabel: p.variantLabel,
  };
}

function cardPriceOf(p: CardRow): { price: number | null; priceFrom: boolean } {
  const { price, from } = cardPrice(
    publicPrice(p.price, p.showPrice),
    p.variants.map((v) => variantPublicPrice(v.price, p)),
    p.variants.map((v) => v.inStock),
  );
  return { price, priceFrom: from };
}

export async function getFeaturedProducts(limit = 8): Promise<ProductCardData[]> {
  "use cache";
  cached();
  const rows = await prisma.product.findMany({
    where: { ...visibleWhere, isFeatured: true },
    orderBy: [{ featuredOrder: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }],
    take: limit,
    select: cardSelect,
  });
  return rows.map(toCard);
}

export async function getNewArrivals(limit = 8): Promise<ProductCardData[]> {
  "use cache";
  cached();
  const rows = await prisma.product.findMany({
    where: visibleWhere,
    orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: limit,
    select: cardSelect,
  });
  return rows.map(toCard);
}

/* ───────────────────────────── Recherche / catalogue ───────────────────────────── */

export type CatalogueQuery = { q: string; categoryId: string | null; page: number };
export type CatalogueResult = { rows: ProductCardData[]; total: number; page: number; pageCount: number };

/**
 * Catalogue filtré : même recherche que l'admin (plein texte français sans accents, fautes de frappe
 * sur le nom, début de référence), limitée aux produits visibles. Expressions identiques aux index
 * (voir docs/database.md). Tri : pertinence si recherche, sinon nouveautés.
 */
export async function searchCatalogue(query: CatalogueQuery): Promise<CatalogueResult> {
  "use cache";
  cached();
  const q = query.q.trim().slice(0, 100);
  const qNormalized = q.toLowerCase();
  const offset = (query.page - 1) * CATALOGUE_PAGE_SIZE;

  const document = Prisma.sql`public.product_search_document(p.name, p.brand, p.reference, p.description)`;
  const tsQuery = Prisma.sql`websearch_to_tsquery('pg_catalog.french'::regconfig, public.immutable_unaccent(${q}))`;
  const nameNormalized = Prisma.sql`public.immutable_unaccent(lower(p.name))`;

  const conditions: Prisma.Sql[] = [Prisma.sql`p.status = 'PUBLISHED'`, Prisma.sql`c.is_active`];
  if (query.categoryId) conditions.push(Prisma.sql`p.category_id = ${query.categoryId}::uuid`);
  if (q) {
    conditions.push(Prisma.sql`(
      ${document} @@ ${tsQuery}
      OR public.immutable_unaccent(${qNormalized}) <% ${nameNormalized}
      OR lower(p.reference) LIKE ${qNormalized.replace(/[\\%_]/g, "\\$&") + "%"}
    )`);
  }
  const where = Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
  const orderBy = q
    ? Prisma.sql`ORDER BY ts_rank(${document}, ${tsQuery}) + word_similarity(public.immutable_unaccent(${qNormalized}), ${nameNormalized}) DESC, p.published_at DESC NULLS LAST`
    : Prisma.sql`ORDER BY p.is_featured DESC, p.published_at DESC NULLS LAST, p.name`;

  const matches = await prisma.$queryRaw<{ id: string; total: bigint }[]>`
    SELECT p.id, count(*) OVER () AS total
    FROM products p JOIN categories c ON c.id = p.category_id
    ${where}
    ${orderBy}
    LIMIT ${CATALOGUE_PAGE_SIZE} OFFSET ${offset}
  `;
  const total = matches.length
    ? Number(matches[0]!.total)
    : Number((await prisma.$queryRaw<{ total: bigint }[]>`SELECT count(*) AS total FROM products p JOIN categories c ON c.id = p.category_id ${where}`)[0]?.total ?? 0);
  const ids = matches.map((m) => m.id);
  const products = ids.length ? await prisma.product.findMany({ where: { id: { in: ids } }, select: cardSelect }) : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  return {
    rows: ids.flatMap((id) => (byId.has(id) ? [toCard(byId.get(id)!)] : [])),
    total,
    page: query.page,
    pageCount: Math.max(1, Math.ceil(total / CATALOGUE_PAGE_SIZE)),
  };
}

/**
 * Recherche par image : produits visibles correspondant à AU MOINS UN des mots-clés (nom, marque, référence,
 * description, ou nom de la catégorie), les plus pertinents d'abord (le 1er mot-clé — le type de produit — compte
 * davantage). Pas de cache : le résultat dépend de la photo. Valeurs toujours passées en paramètres SQL.
 */
export async function searchByKeywords(keywords: readonly string[], limit = 12): Promise<ProductCardData[]> {
  const terms = keywords.map((k) => k.trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 6);
  if (!terms.length) return [];
  const document = Prisma.sql`public.product_search_document(p.name, p.brand, p.reference, p.description)`;
  const nameNormalized = Prisma.sql`public.immutable_unaccent(lower(p.name))`;
  const categoryNormalized = Prisma.sql`public.immutable_unaccent(lower(c.name))`;
  const perTerm = terms.map((term, index) => {
    const tsQuery = Prisma.sql`websearch_to_tsquery('pg_catalog.french'::regconfig, public.immutable_unaccent(${term}))`;
    const plain = Prisma.sql`public.immutable_unaccent(${term})`;
    const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
    const weight = index === 0 ? 3 : 1;
    return {
      match: Prisma.sql`(${document} @@ ${tsQuery} OR ${plain} <% ${nameNormalized} OR ${categoryNormalized} LIKE public.immutable_unaccent(${like}))`,
      score: Prisma.sql`${weight}::float8 * (
        (CASE WHEN ${document} @@ ${tsQuery} THEN 1 ELSE 0 END)
        + ts_rank(${document}, ${tsQuery})
        + word_similarity(${plain}, ${nameNormalized})
        + (CASE WHEN ${categoryNormalized} LIKE public.immutable_unaccent(${like}) THEN 0.5 ELSE 0 END)
      )`,
    };
  });
  const matches = await prisma.$queryRaw<{ id: string }[]>`
    SELECT p.id
    FROM products p JOIN categories c ON c.id = p.category_id
    WHERE p.status = 'PUBLISHED' AND c.is_active AND (${Prisma.join(perTerm.map((t) => t.match), " OR ")})
    ORDER BY (${Prisma.join(perTerm.map((t) => t.score), " + ")}) DESC, p.published_at DESC NULLS LAST
    LIMIT ${limit}
  `;
  const ids = matches.map((m) => m.id);
  const products = ids.length ? await prisma.product.findMany({ where: { id: { in: ids } }, select: cardSelect }) : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  return ids.flatMap((id) => (byId.has(id) ? [toCard(byId.get(id)!)] : []));
}

/* ───────────────────────────── Fiche produit ───────────────────────────── */

export type PublicProduct = ProductDetailData & { categoryId: string; updatedAt: Date };

/** Produit visible par son adresse, ou null (inconnu, brouillon, masqué, catégorie masquée). */
export async function getPublicProduct(slug: string): Promise<PublicProduct | null> {
  "use cache";
  cached();
  // Les deux lectures en parallèle ; seulement les colonnes affichées.
  const [product, defaultNumber] = await Promise.all([
    prisma.product.findFirst({
      where: { slug, ...visibleWhere },
      select: {
        id: true, name: true, slug: true, description: true, reference: true, brand: true, status: true,
        price: true, showPrice: true, directOrderEnabled: true, updatedAt: true, variantLabel: true,
        category: { select: { id: true, name: true, slug: true, isActive: true, icon: true, whatsappNumber: { select: { phone: true, isActive: true } } } },
        images: { orderBy: { position: "asc" }, select: { id: true, storageKey: true, width: true, height: true } },
        variants: { orderBy: { sortOrder: "asc" }, select: { id: true, label: true, price: true, inStock: true } },
      },
    }),
    prisma.whatsappNumber.findFirst({ where: { isDefault: true }, select: { phone: true, isActive: true } }),
  ]);
  if (!product) return null;
  const { whatsappNumber, id: categoryId, icon, ...rest } = product.category;
  const category = { ...rest, icon: categoryIconKey(icon, rest.name) };
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    reference: product.reference,
    brand: product.brand,
    status: product.status,
    category,
    categoryId,
    images: product.images,
    whatsappPhone: pickWhatsappPhone(whatsappNumber, defaultNumber),
    price: publicPrice(product.price, product.showPrice),
    // Mode présentation client : bouton « Acheter » masqué et /commander introuvable (réglage du produit conservé).
    directOrderEnabled: product.directOrderEnabled && !isDemoClientStage(),
    variantLabel: product.variantLabel,
    variants: publicVariants(product),
    updatedAt: product.updatedAt,
  };
}

/** Autres produits de la même catégorie (mis en avant puis récents). */
export async function getRelatedProducts(categoryId: string, excludeId: string, limit = 4): Promise<ProductCardData[]> {
  "use cache";
  cached();
  const rows = await prisma.product.findMany({
    where: { ...visibleWhere, categoryId, id: { not: excludeId } },
    orderBy: [{ isFeatured: "desc" }, { publishedAt: { sort: "desc", nulls: "last" } }],
    take: limit,
    select: cardSelect,
  });
  return rows.map(toCard);
}

/* ───────────────────────────── Plan du site (sitemap) ───────────────────────────── */

export async function getSitemapEntries(): Promise<{ products: { slug: string; updatedAt: Date }[]; categories: string[] }> {
  "use cache";
  cached();
  const [products, categories] = await Promise.all([
    prisma.product.findMany({ where: visibleWhere, select: { slug: true, updatedAt: true }, orderBy: { updatedAt: "desc" } }),
    getPublicCategories(),
  ]);
  return { products, categories: categories.map((c) => c.slug) };
}
