// Fiche produit du site public. Utilisée aussi par l'aperçu admin (/admin/produits/<id>/apercu)
// pour que l'aperçu soit exactement ce que verra le client. Prix affiché seulement s'il est à afficher
// (product.price non null) ; sinon « Prix et disponibilité sur demande ».
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { whatsappUrl } from "@/lib/phone";
import { defaultVariantId, variantMessage } from "@/lib/product-variants";
import { productWhatsappValues, renderWhatsappTemplate } from "@/lib/whatsapp-template";
import type { ProductDetailData } from "@/server/products/preview";
import { ProductGallery } from "./product-gallery";
import { ProductPlaceholder } from "./product-placeholder";
import { MobileActionBar, PurchasePanel, type PurchaseOption } from "./product-purchase";
import { VariantPurchase } from "./variant-purchase";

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
  // Liens calculés ici (serveur) : produit seul, ou une entrée par variante (variante incluse dans le message
  // WhatsApp et dans l'adresse de la page « Commander »).
  const waHrefFor = (price: number | null, variant: string) =>
    product.whatsappPhone
      ? whatsappUrl(
          product.whatsappPhone,
          renderWhatsappTemplate(
            messageTemplate,
            productWhatsappValues({ name: product.name, reference: product.reference, price, categoryName: product.category.name }, productUrl, storeName, variant),
          ),
        )
      : null;
  const orderHref = `/produits/${product.slug}/commander`;
  const single: PurchaseOption = { id: null, label: null, price: product.price, inStock: true, waHref: waHrefFor(product.price, ""), orderHref };
  const options: PurchaseOption[] = product.variants.map((v) => ({
    id: v.id,
    label: v.label,
    price: v.price,
    inStock: v.inStock,
    waHref: waHrefFor(v.price, variantMessage(product.variantLabel, v.label)),
    orderHref: `${orderHref}?taille=${v.id}`,
  }));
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

          {options.length > 0 ? (
            <VariantPurchase
              optionLabel={product.variantLabel}
              options={options}
              initialId={defaultVariantId(product.variants)}
              directOrderEnabled={product.directOrderEnabled}
              preview={preview}
            />
          ) : (
            <PurchasePanel option={single} directOrderEnabled={product.directOrderEnabled} preview={preview} />
          )}

          {product.description && (
            <section className="grid gap-2">
              <h2 className="text-base font-semibold text-slate-900">Description</h2>
              <p className="whitespace-pre-line leading-relaxed text-slate-700">{product.description}</p>
            </section>
          )}
        </div>
      </div>

      {/* Mobile : boutons toujours visibles en bas de l'écran (pas dans l'aperçu admin). Commande directe
          activée : « Acheter » en grand + WhatsApp en icône ; sinon WhatsApp seul. Produit à variantes : barre rendue
          par VariantPurchase (variante choisie). */}
      {!preview && options.length === 0 && <MobileActionBar option={single} directOrderEnabled={product.directOrderEnabled} />}
    </article>
  );
}
