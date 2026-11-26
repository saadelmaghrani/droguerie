import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Phone, ShoppingBag } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { WhatsappIcon } from "@/components/site/whatsapp-icon";
import { formatPhone, whatsappUrl } from "@/lib/phone";
import { formatPrice } from "@/lib/price";
import { requireAdmin } from "@/server/auth/dal";
import { listOrders } from "@/server/orders/service";
import { PageHeader } from "../_components/page-header";

export const metadata: Metadata = { title: "Commandes" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Casablanca" });

async function OrdersContent() {
  await requireAdmin(); // 1. vérification de la session, AVANT la lecture des données
  const orders = await listOrders();

  if (orders.length === 0) {
    return (
      <div className="grid justify-items-center gap-2 rounded-xl border bg-card px-6 py-14 text-center">
        <ShoppingBag className="size-8 text-muted-foreground" aria-hidden />
        <p className="font-medium">Aucune commande pour le moment</p>
        <p className="max-w-md text-sm text-muted-foreground">
          Les demandes envoyées avec le bouton « Acheter » apparaissent ici. Activez la commande directe produit par produit
          (fiche produit › Prix et commande, ou menu « … » de la liste des produits).
        </p>
      </div>
    );
  }

  return (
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
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {orders.map((o) => (
            <tr key={o.id} className="align-top transition-colors hover:bg-muted/40">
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
              <td className="px-4 py-4">{o.customerName}</td>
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <>
      <PageHeader title="Commandes" description="Demandes envoyées avec le bouton « Acheter » (commande directe), les plus récentes en premier." />
      <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
        <OrdersContent />
      </Suspense>
    </>
  );
}
