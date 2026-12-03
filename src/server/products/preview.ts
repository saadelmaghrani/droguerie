// Données de la fiche produit telle qu'elle apparaît sur le site (aperçu admin, puis site public).
// Sans authentification : la page d'aperçu appelle requireAdmin() AVANT.
import "server-only";

import { categoryIconKey, type IconKey } from "@/lib/category-icons";
import { isDemoClientStage } from "@/lib/demo-stage";
import { publicPrice } from "@/lib/price";
import { prisma } from "@/lib/prisma";
import { variantPublicPrice } from "@/lib/product-variants";
import { pickWhatsappPhone } from "@/lib/product-visibility";
import type { ProductStatusValue } from "@/lib/product-status";

export type ProductDetailData = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  reference: string | null;
  brand: string | null;
  status: ProductStatusValue;
  /** icon : pictogramme de la catégorie (image par défaut d'un produit sans photo). */
  category: { name: string; slug: string; isActive: boolean; icon: IconKey };
  images: { id: string; storageKey: string; width: number; height: number }[];
  /** Numéro WhatsApp résolu (catégorie, sinon défaut), ou null. */
  whatsappPhone: string | null;
  /** Prix à afficher (DH) : seulement si « Afficher le prix » ET renseigné, sinon null (jamais la valeur masquée). */
  price: number | null;
  /** Commande directe activée : bouton « Acheter » (formulaire de livraison) en plus de WhatsApp. */
  directOrderEnabled: boolean;
  /** Variantes / tailles (vide = produit simple) et nom de l'option (null = « Taille »). */
  variantLabel: string | null;
  variants: PublicVariant[];
};

/** Variante telle qu'envoyée au navigateur : prix déjà filtré (null si le prix n'est pas affiché). */
export type PublicVariant = { id: string; label: string; price: number | null; inStock: boolean };

export function publicVariants(
  product: { price: { toString(): string } | null; showPrice: boolean; variants: { id: string; label: string; price: { toString(): string } | null; inStock: boolean }[] },
): PublicVariant[] {
  return product.variants.map((v) => ({ id: v.id, label: v.label, price: variantPublicPrice(v.price, product), inStock: v.inStock }));
}

export async function getProductDetail(id: string): Promise<ProductDetailData | null> {
  const [product, defaultNumber] = await Promise.all([
    prisma.product.findUnique({
      where: { id },
      include: {
        category: {
          select: { name: true, slug: true, isActive: true, icon: true, whatsappNumber: { select: { phone: true, isActive: true } } },
        },
        images: { orderBy: { position: "asc" }, select: { id: true, storageKey: true, width: true, height: true } },
        variants: { orderBy: { sortOrder: "asc" }, select: { id: true, label: true, price: true, inStock: true } },
      },
    }),
    prisma.whatsappNumber.findFirst({ where: { isDefault: true }, select: { phone: true, isActive: true } }),
  ]);
  if (!product) return null;

  const { whatsappNumber, icon, ...rest } = product.category;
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
    images: product.images,
    whatsappPhone: pickWhatsappPhone(whatsappNumber, defaultNumber),
    price: publicPrice(product.price, product.showPrice),
    directOrderEnabled: product.directOrderEnabled && !isDemoClientStage(),
    variantLabel: product.variantLabel,
    variants: publicVariants(product),
  };
}
