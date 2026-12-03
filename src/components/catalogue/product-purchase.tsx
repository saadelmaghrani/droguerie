// Bloc d'achat de la fiche produit (prix, « Acheter », WhatsApp) et barre fixe mobile.
// Composants d'affichage purs : rendus par le serveur pour un produit simple (aucun JavaScript), et par
// variant-purchase.tsx (navigateur) pour un produit à variantes, avec la variante choisie.
// Les liens (WhatsApp prérempli, page « Commander ») sont calculés par le serveur pour chaque variante.
import Link from "next/link";
import type { ReactNode } from "react";
import { ShoppingBag } from "lucide-react";
import { formatPrice } from "@/lib/price";
import { WhatsappIcon } from "@/components/site/whatsapp-icon";

/** Choix affiché : le produit lui-même (label null) ou une de ses variantes. */
export type PurchaseOption = {
  id: string | null;
  label: string | null;
  /** Prix public (null : masqué ou non renseigné → « sur demande »). */
  price: number | null;
  inStock: boolean;
  /** Lien wa.me avec le message prérempli (variante incluse), ou null si aucun numéro WhatsApp. */
  waHref: string | null;
  /** Page « Commander » (avec ?taille=… pour une variante). */
  orderHref: string;
};

const BUY_CLASS =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-5 py-2 text-center font-semibold text-[var(--brand-foreground)] shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const BUY_DISABLED = "cursor-not-allowed opacity-50 hover:opacity-50";

export const ctaLabelOf = (option: PurchaseOption) =>
  option.label !== null && !option.inStock
    ? "Demander un délai sur WhatsApp"
    : option.price !== null
      ? "Commander sur WhatsApp"
      : "Demander le prix sur WhatsApp";

export function PurchasePanel({
  option,
  directOrderEnabled,
  preview,
  children,
}: {
  option: PurchaseOption;
  directOrderEnabled: boolean;
  /** Aperçu admin : bouton « Acheter » inactif. */
  preview: boolean;
  /** Choix de la variante (pastilles), au-dessus du prix. */
  children?: ReactNode;
}) {
  const hasPrice = option.price !== null;
  const soldOut = option.label !== null && !option.inStock;
  return (
    <div className="grid gap-2 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200" data-purchase>
      {children}
      {hasPrice ? (
        <>
          <p className="text-2xl font-semibold tabular-nums tracking-tight text-slate-900" data-purchase-price>
            {formatPrice(option.price!)}
          </p>
          {!soldOut && <p className="text-sm text-slate-600">Disponibilité et commande : contactez-nous directement sur WhatsApp.</p>}
        </>
      ) : (
        !soldOut && <p className="text-sm text-slate-600">Prix et disponibilité sur demande : contactez-nous directement sur WhatsApp.</p>
      )}
      {soldOut && (
        <p className="text-sm font-medium text-amber-800" data-purchase-stock>
          « {option.label} » est épuisé pour le moment. Demandez un délai sur WhatsApp.
        </p>
      )}
      {directOrderEnabled &&
        (preview || soldOut ? (
          <span className={`${BUY_CLASS} ${soldOut ? BUY_DISABLED : ""}`} aria-disabled title={soldOut ? "Variante épuisée" : "Aperçu : bouton actif sur le site"}>
            <ShoppingBag className="size-5" aria-hidden />
            Acheter
          </span>
        ) : (
          <Link href={option.orderHref} className={BUY_CLASS}>
            <ShoppingBag className="size-5" aria-hidden />
            Acheter
          </Link>
        ))}
      {option.waHref ? (
        <a
          href={option.waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-2 text-center font-semibold text-slate-900 shadow-sm transition hover:bg-[#1ebe5b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          <WhatsappIcon className="size-5" />
          {ctaLabelOf(option)}
        </a>
      ) : (
        <p className="text-sm text-slate-500">Contact WhatsApp momentanément indisponible.</p>
      )}
    </div>
  );
}

/** Mobile : boutons toujours visibles en bas de l'écran (pas dans l'aperçu admin). Voir data-mobile-action-bar (globals.css). */
export function MobileActionBar({ option, directOrderEnabled }: { option: PurchaseOption; directOrderEnabled: boolean }) {
  if (!option.waHref && !directOrderEnabled) return null;
  const soldOut = option.label !== null && !option.inStock;
  const ctaLabel = ctaLabelOf(option);
  return (
    <div data-mobile-action-bar className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      {directOrderEnabled &&
        (soldOut ? (
          <span data-sticky-buy aria-disabled title="Variante épuisée" className={`${BUY_CLASS} ${BUY_DISABLED} h-12 min-h-0 flex-1 px-4`}>
            <ShoppingBag className="size-5 shrink-0" aria-hidden />
            Épuisé
          </span>
        ) : (
          <Link href={option.orderHref} data-sticky-buy className={`${BUY_CLASS} h-12 min-h-0 flex-1 px-4`}>
            <ShoppingBag className="size-5 shrink-0" aria-hidden />
            Acheter
          </Link>
        ))}
      {option.waHref && (
        <a
          href={option.waHref}
          target="_blank"
          rel="noopener noreferrer"
          data-sticky-whatsapp
          aria-label={directOrderEnabled ? ctaLabel : undefined}
          className={`flex h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] font-semibold text-slate-900 shadow-sm active:bg-[#1ebe5b] ${
            directOrderEnabled ? "w-12 shrink-0" : "flex-1 px-4"
          }`}
        >
          <WhatsappIcon className="size-5 shrink-0" />
          {!directOrderEnabled && <span className="truncate">{ctaLabel}</span>}
        </a>
      )}
    </div>
  );
}
