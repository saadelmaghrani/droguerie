// Commandes directes (bouton « Acheter »). Sans authentification : appelé par actions.ts (formulaire PUBLIC)
// et par la page admin « Commandes » (qui vérifie l'admin AVANT).
import "server-only";

import { publicPrice } from "@/lib/price";
import { variantMessage, variantPublicPrice } from "@/lib/product-variants";
import { createRateWindow } from "@/lib/rate-window";
import type { OrderFormValues, OrderStatus, OrderUpdateData } from "@/lib/order-form";
import { prisma } from "@/lib/prisma";

/** Produit commandable : visible sur le site (publié + catégorie visible) ET commande directe activée. */
const orderableWhere = (slug: string) => ({
  slug,
  status: "PUBLISHED" as const,
  directOrderEnabled: true,
  category: { isActive: true },
});

export async function getOrderableProduct(slug: string) {
  return prisma.product.findFirst({
    where: orderableWhere(slug),
    select: {
      id: true, name: true, slug: true, reference: true, price: true, showPrice: true, variantLabel: true,
      variants: { select: { id: true, label: true, price: true, inStock: true } },
    },
  });
}

export type CreateOrderResult = { ok: true; number: number } | { ok: false; reason: "unavailable" | "variant" };

/**
 * Enregistre la demande. Refusée si le produit n'est plus commandable (masqué, option coupée entre-temps…) →
 * « unavailable », ou si la taille choisie n'existe plus / est épuisée, ou si AUCUNE taille n'est choisie alors que
 * le produit se vend par taille (onglet ouvert avant l'ajout des tailles, requête forgée) → « variant ».
 * Taille : inscrite dans le nom enregistré (« Vis — Taille : 4×40 mm »), prix de la taille.
 */
export async function createOrder(slug: string, data: OrderFormValues, variantId: string | null = null): Promise<CreateOrderResult> {
  const product = await getOrderableProduct(slug);
  if (!product) return { ok: false, reason: "unavailable" };
  const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
  if (variantId && (!variant || !variant.inStock)) return { ok: false, reason: "variant" };
  if (!variantId && product.variants.length > 0) return { ok: false, reason: "variant" };
  const order = await prisma.order.create({
    data: {
      productId: product.id,
      productName: variant ? `${product.name} — ${variantMessage(product.variantLabel, variant.label)}` : product.name,
      productReference: product.reference,
      // Prix seulement s'il était affiché au client (jamais un prix masqué).
      unitPrice: variant ? variantPublicPrice(variant.price, product) : publicPrice(product.price, product.showPrice),
      customerName: data.customerName,
      city: data.city,
      address: data.address,
      phone: data.phone,
    },
    select: { number: true },
  });
  return { ok: true, number: order.number };
}

export type OrderRow = {
  id: string;
  number: number;
  createdAt: Date;
  productName: string;
  productReference: string | null;
  /** Fiche encore existante (lien) ; null si le produit a été supprimé depuis. */
  productId: string | null;
  unitPrice: number | null;
  customerName: string;
  city: string;
  address: string;
  phone: string;
  status: OrderStatus;
  adminNote: string | null;
};

export async function listOrders(limit = 200): Promise<OrderRow[]> {
  const rows = await prisma.order.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true, number: true, createdAt: true, productName: true, productReference: true, productId: true, unitPrice: true,
      customerName: true, city: true, address: true, phone: true, status: true, adminNote: true,
    },
  });
  return rows.map((o) => ({ ...o, unitPrice: o.unitPrice === null ? null : Number(o.unitPrice) }));
}

/** Nombre de commandes par statut (compteurs de la page « Commandes »). */
export async function countOrdersByStatus(): Promise<Record<OrderStatus, number>> {
  const groups = await prisma.order.groupBy({ by: ["status"], _count: { _all: true } });
  const counts: Record<OrderStatus, number> = { NEW: 0, CONFIRMED: 0, DELIVERED: 0, CANCELLED: 0 };
  for (const g of groups) counts[g.status] = g._count._all;
  return counts;
}

/** Admin : coordonnées du client, statut et note. false si la commande n'existe plus. */
export async function updateOrder(id: string, data: OrderUpdateData): Promise<boolean> {
  const { count } = await prisma.order.updateMany({ where: { id }, data });
  return count === 1;
}

/** Admin : suppression définitive. false si la commande n'existe plus. */
export async function deleteOrder(id: string): Promise<boolean> {
  const { count } = await prisma.order.deleteMany({ where: { id } });
  return count === 1;
}

/** Anti-abus : au plus 5 demandes par adresse IP sur 10 minutes (mémoire du serveur, une instance). */
export const tooManyOrders = createRateWindow({ max: 5, windowMs: 10 * 60 * 1000 });
