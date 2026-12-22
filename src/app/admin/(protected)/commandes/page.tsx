import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Phone, ShoppingBag, StickyNote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { WhatsappIcon } from "@/components/site/whatsapp-icon";
import { formatPhone, whatsappUrl } from "@/lib/phone";
import { ORDER_STATUS_LABELS, ORDER_STATUSES, type OrderStatus } from "@/lib/order-form";
import { formatPrice } from "@/lib/price";
import { isDemoClientStage } from "@/lib/demo-stage";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/server/auth/dal";
import { countOrdersByStatus, listOrders } from "@/server/orders/service";
import { PageHeader } from "../_components/page-header";
import { ShoppingBag as ShoppingBagIcon } from "lucide-react";
import { OrderActions } from "./_components/order-actions";

export const metadata: Metadata = { title: "Commandes" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Casablanca" });

const STATUS_STYLE: Record<OrderStatus, string> = {
  NEW: "border-sky-200 bg-sky-50 text-sky-800",
  CONFIRMED: "border-amber-200 bg-amber-50 text-amber-800",
  DELIVERED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  CANCELLED: "border-slate-200 bg-slate-100 text-slate-600",
};

/** Compteurs par statut (recalculés après chaque modification ou suppression). */
function StatusCounts({ counts }: { counts: Record<OrderStatus, number> }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Commandes par statut">
      {ORDER_STATUSES.map((status) => (
        <li key={status} data-status-count={status} className="grid gap-1 rounded-xl border bg-card px-4 py-3 shadow-xs">
          <span className="text-xs font-medium text-muted-foreground">
            {ORDER_STATUS_LABELS[status]}
            {counts[status] > 1 ? "s" : ""}
          </span>
          <span className="text-2xl font-semibold tabular-nums">{counts[status]}</span>
        </li>
      ))}
    </ul>
  );
}

async function OrdersContent() {
  await requireAdmin(); // 1. vérification de la session, AVANT la lecture des données
  if (isDemoClientStage()) notFound(); // mode présentation client
  const [orders, counts] = await Promise.all([listOrders(), countOrdersByStatus()]);

  if (orders.length === 0) {
    return (
      <div className="grid justify-items-center gap-2 rounded-xl border bg-card px-6 py-14 text-center">
        <ShoppingBag className="size-8 text-muted-foreground" aria-hidden />
        <p className="font-medium">Aucune commande pour le moment</p>
        <p className="max-w-md text-sm text-muted-foreground">
          Les demandes du bouton « Acheter » arrivent ici. La commande directe s&apos;active par produit : fiche › Prix et
          commande, ou menu « … » de la liste.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <StatusCounts counts={counts} />
      <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
        <table className="w-full border-collapse text-sm" aria-label="Commandes">
          <thead className="border-b bg-muted/60 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            <tr>
              <th scope="col" className="h-11 px-4 text-left align-middle">N°</th>
              <th scope="col" className="h-11 px-4 text-left align-middle">Reçue le</th>
              <th scope="col" className="h-11 px-4 text-left align-middle">Produit</th>
              <th scope="col" className="h-11 px-4 text-left align-middle">Client</th>
              <th scope="col" className="h-11 px-4 text-left align-middle">Livraison</th>
              <th scope="col" className="h-11 px-4 text-left align-middle">Téléphone</th>
              <th scope="col" className="h-11 px-4 text-left align-middle">Statut</th>
              <th scope="col" className="h-11 w-12 px-2 align-middle"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {orders.map((o) => (
              <tr key={o.id} data-order={o.number} className="align-top transition-colors hover:bg-muted/40">
                <td className="px-4 py-4 font-medium tabular-nums">{o.number}</td>
                <td className="whitespace-nowrap px-4 py-4 text-muted-foreground tabular-nums">{dateFormat.format(o.createdAt)}</td>
                <td className="max-w-64 px-4 py-4">
                  {o.productId ? (
                    <Link href={`/admin/produits/${o.productId}`} className="font-medium hover:underline">{o.productName}</Link>
                  ) : (
                    <span className="font-medium">{o.productName} <span className="text-xs font-normal text-muted-foreground">(supprimé)</span></span>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {[o.productReference && `Réf. ${o.productReference}`, o.unitPrice !== null ? formatPrice(o.unitPrice) : "Prix sur demande"].filter(Boolean).join(" · ")}
                  </p>
                </td>
                <td className="max-w-56 px-4 py-4">
                  <p>{o.customerName}</p>
                  {o.adminNote && (
                    <p className="mt-1 flex items-start gap-1 text-xs text-muted-foreground" title="Note interne">
                      <StickyNote className="mt-0.5 size-3 shrink-0" aria-hidden />
                      <span className="whitespace-pre-line">{o.adminNote}</span>
                    </p>
                  )}
                </td>
                <td className="max-w-72 px-4 py-4">
                  <p className="font-medium">{o.city}</p>
                  <p className="whitespace-pre-line text-muted-foreground">{o.address}</p>
                </td>
                <td className="px-4 py-4">
                  <div className="grid gap-1.5">
                    <a href={`tel:+${o.phone}`} className="inline-flex items-center gap-1.5 whitespace-nowrap hover:underline">
                      <Phone className="size-3.5" aria-hidden />
                      {formatPhone(o.phone)}
                    </a>
                    <a
                      href={whatsappUrl(o.phone, `Bonjour ${o.customerName}, nous avons bien reçu votre demande n° ${o.number} (${o.productName}).`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground hover:text-foreground hover:underline"
                    >
                      <WhatsappIcon className="size-3.5" />
                      Confirmer sur WhatsApp
                    </a>
                  </div>
                </td>
                <td className="px-4 py-4">
                  <Badge variant="outline" className={STATUS_STYLE[o.status]}>{ORDER_STATUS_LABELS[o.status]}</Badge>
                </td>
                <td className="px-2 py-3 text-right">
                  <OrderActions
                    order={{ id: o.id, number: o.number, customerName: o.customerName, city: o.city, address: o.address, phone: o.phone, status: o.status, adminNote: o.adminNote }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <>
      <PageHeader icon={ShoppingBagIcon} title="Commandes" description="Demandes envoyées avec le bouton « Acheter » (commande directe), les plus récentes en premier." />
      <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
        <OrdersContent />
      </Suspense>
    </>
  );
}
