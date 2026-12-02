// Fiche produit du site public. Utilisée aussi par l'aperçu admin (/admin/produits/<id>/apercu)
// pour que l'aperçu soit exactement ce que verra le client. Prix affiché seulement s'il est à afficher
// (product.price non null) ; sinon « Prix et disponibilité sur demande ».
import Link from "next/link";
import { ChevronRight, ShoppingBag } from "lucide-react";
import { whatsappUrl } from "@/lib/phone";
import { formatPrice } from "@/lib/price";
import { productWhatsappValues, renderWhatsappTemplate } from "@/lib/whatsapp-template";
import type { ProductDetailData } from "@/server/products/preview";
import { WhatsappIcon } from "@/components/site/whatsapp-icon";
import { ProductGallery } from "./product-gallery";
import { ProductPlaceholder } from "./product-placeholder";

export function ProductDetail({
  product,
  preview = false,
  productUrl = null,
  messageTemplate = null,
  storeName = "",
}: {
  product: ProductDetailData;
  preview?: boolean;
  /** Adresse complète de la fiche, ajoutée au message WhatsApp (null si SITE_URL n'est pas configurée). */
  productUrl?: string | null;
  /** Modèle du message WhatsApp (Paramètres) ; null = message par défaut. */
  messageTemplate?: string | null;
  storeName?: string;
}) {
  // Dans l'aperçu, les pages catégorie / accueil du site n'existent pas forcément : pas de liens.
  const waHref = product.whatsappPhone
    ? whatsappUrl(
        product.whatsappPhone,
        renderWhatsappTemplate(
          messageTemplate,
          productWhatsappValues({ name: product.name, reference: product.reference, price: product.price, categoryName: product.category.name }, productUrl, storeName),
        ),
      )
    : null;
  const hasPrice = product.price !== null;
  const ctaLabel = hasPrice ? "Commander sur WhatsApp" : "Demander le prix sur WhatsApp";
  // Commande directe (option du produit) : « Acheter » en premier, WhatsApp reste disponible à côté.
  const orderHref = `/produits/${product.slug}/commander`;
  const buyClass =
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-5 py-2 text-center font-semibold text-[var(--brand-foreground)] shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
  const crumb = (href: string, label: string) =>
    preview ? <span>{label}</span> : <Link href={href} className="hover:text-slate-900 hover:underline">{label}</Link>;

  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <nav aria-label="Fil d'Ariane" className="mb-6 flex flex-wrap items-center gap-1 text-sm text-slate-500">
        {crumb("/", "Accueil")}
        <ChevronRight className="size-3.5" aria-hidden />
        {crumb(`/categories/${product.category.slug}`, product.category.name)}
        <ChevronRight className="size-3.5" aria-hidden />
        <span className="truncate text-slate-900" aria-current="page">{product.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <ProductGallery images={product.images} productName={product.name} placeholder={<ProductPlaceholder icon={product.category.icon} size="lg" />} />

        <div className="grid content-start gap-5">
          <div className="grid gap-2">
            {product.brand && <p className="text-sm font-medium uppercase tracking-wide text-slate-500">{product.brand}</p>}
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance sm:text-3xl">{product.name}</h1>
            {product.reference && <p className="text-sm text-slate-500">Réf. {product.reference}</p>}
          </div>

          <div className="grid gap-2 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
            {hasPrice ? (
              <>
                <p className="text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{formatPrice(product.price!)}</p>
                <p className="text-sm text-slate-600">Disponibilité et commande : contactez-nous directement sur WhatsApp.</p>
              </>
            ) : (
              <p className="text-sm text-slate-600">
                Prix et disponibilité sur demande : contactez-nous directement sur WhatsApp.
              </p>
            )}
            {product.directOrderEnabled &&
              (preview ? (
                <span className={buyClass} aria-disabled title="Aperçu : bouton actif sur le site">
                  <ShoppingBag className="size-5" aria-hidden />
                  Acheter
                </span>
              ) : (
                <Link href={orderHref} className={buyClass}>
                  <ShoppingBag className="size-5" aria-hidden />
                  Acheter
                </Link>
              ))}
            {product.whatsappPhone ? (
              <a
                href={waHref!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-2 text-center font-semibold text-slate-900 shadow-sm transition hover:bg-[#1ebe5b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                <WhatsappIcon className="size-5" />
                {ctaLabel}
              </a>
            ) : (
              <p className="text-sm text-slate-500">Contact WhatsApp momentanément indisponible.</p>
            )}
          </div>

          {product.description && (
            <section className="grid gap-2">
              <h2 className="text-base font-semibold text-slate-900">Description</h2>
              <p className="whitespace-pre-line leading-relaxed text-slate-700">{product.description}</p>
            </section>
          )}
        </div>
      </div>

      {/* Mobile : boutons toujours visibles en bas de l'écran (pas dans l'aperçu admin). Commande directe
          activée : « Acheter » en grand + WhatsApp en icône ; sinon WhatsApp seul, comme avant. */}
      {(waHref || product.directOrderEnabled) && !preview && (
        <>
          {/* Place réservée sous le pied de page : voir data-mobile-action-bar dans globals.css. */}
          <div data-mobile-action-bar className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
            {product.directOrderEnabled && (
              <Link href={orderHref} data-sticky-buy className={`${buyClass} h-12 min-h-0 flex-1 px-4`}>
                <ShoppingBag className="size-5 shrink-0" aria-hidden />
                Acheter
              </Link>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                data-sticky-whatsapp
                aria-label={product.directOrderEnabled ? ctaLabel : undefined}
                className={`flex h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] font-semibold text-slate-900 shadow-sm active:bg-[#1ebe5b] ${
                  product.directOrderEnabled ? "w-12 shrink-0" : "flex-1 px-4"
                }`}
              >
                <WhatsappIcon className="size-5 shrink-0" />
                {!product.directOrderEnabled && <span className="truncate">{ctaLabel}</span>}
              </a>
            )}
          </div>
        </>
      )}
    </article>
  );
}
