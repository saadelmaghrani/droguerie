// Commande directe : /produits/<adresse>/commander (bouton « Acheter » de la fiche).
// Seulement pour un produit visible dont la commande directe est activée ; sinon page introuvable.
// Pas d'indexation Google (page de formulaire).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";
import { ProductPlaceholder } from "@/components/catalogue/product-placeholder";
import { OrderForm } from "@/components/site/order-form";
import { WhatsappIcon } from "@/components/site/whatsapp-icon";
import { mediaUrl } from "@/lib/media";
import { whatsappUrl } from "@/lib/phone";
import { formatPrice } from "@/lib/price";
import { defaultVariantId, variantMessage } from "@/lib/product-variants";
import { productWhatsappValues, renderWhatsappTemplate } from "@/lib/whatsapp-template";
import { absoluteUrl } from "@/lib/site-url";
import { getPublicProduct, getPublicSettings } from "@/server/catalogue/queries";
import { placeOrder } from "@/server/orders/actions";

type Params = Promise<{ slug: string }>;
type Search = Promise<{ taille?: string | string[] }>;

export const metadata: Metadata = { title: "Commander", robots: { index: false, follow: false } };

async function Content({ params, searchParams }: { params: Params; searchParams: Search }) {
  await connection();
  const [product, settings, search] = await Promise.all([getPublicProduct((await params).slug), getPublicSettings(), searchParams]);
  if (!product || !product.directOrderEnabled) notFound();
  // Taille choisie sur la fiche (?taille=<id>) ; inconnue → première taille disponible (produit à variantes).
  const wanted = typeof search.taille === "string" ? search.taille : null;
  const variant = product.variants.find((v) => v.id === wanted) ?? product.variants.find((v) => v.id === defaultVariantId(product.variants));
  const price = variant ? variant.price : product.price;
  const soldOut = variant !== undefined && !variant.inStock;
  const image = product.images[0];
  const waHref = product.whatsappPhone
    ? whatsappUrl(
        product.whatsappPhone,
        renderWhatsappTemplate(
          settings.whatsappMessageTemplate,
          productWhatsappValues(
            { name: product.name, reference: product.reference, price, categoryName: product.category.name },
            absoluteUrl(`/produits/${product.slug}`),
            settings.storeName,
            variant ? variantMessage(product.variantLabel, variant.label) : "",
          ),
        ),
      )
    : null;

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-6 sm:px-6 lg:py-10">
      <Link href={`/produits/${product.slug}`} className="inline-flex w-fit items-center gap-1 text-sm text-slate-600 hover:text-slate-900 hover:underline">
        <ChevronLeft className="size-4" aria-hidden />
        Retour au produit
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Commander</h1>

      {/* Récapitulatif du produit */}
      <section aria-label="Produit commandé" className="flex items-center gap-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- miniature WebP déjà générée
            <img src={mediaUrl(image.storageKey, 320)} alt="" className="absolute inset-0 size-full object-contain p-1" />
          ) : (
            <ProductPlaceholder icon={product.category.icon} className="absolute inset-0" />
          )}
        </div>
        <div className="grid min-w-0 gap-0.5">
          {product.brand && <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{product.brand}</p>}
          <p className="font-medium text-slate-900">{product.name}</p>
          {variant && (
            <p className="text-sm text-slate-700" data-order-variant>
              {variantMessage(product.variantLabel, variant.label)}
            </p>
          )}
          <p className="text-sm text-slate-600">{price !== null ? formatPrice(price) : "Prix confirmé par téléphone"}</p>
        </div>
      </section>

      <section aria-labelledby="livraison" className="grid gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
        <div className="grid gap-1">
          <h2 id="livraison" className="text-lg font-semibold text-slate-900">Vos coordonnées de livraison</h2>
          <p className="text-sm text-slate-600">Tous les champs sont obligatoires.</p>
        </div>
        {soldOut ? (
          <p className="text-sm font-medium text-amber-800">
            Cette taille est épuisée pour le moment.{" "}
            <Link href={`/produits/${product.slug}`} className="underline">Choisir une autre taille</Link> ou écrivez-nous sur WhatsApp.
          </p>
        ) : (
          <OrderForm action={placeOrder.bind(null, product.slug, variant?.id ?? null)} />
        )}
      </section>

      {waHref && (
        <p className="text-center text-sm text-slate-600">
          Une question avant de commander ?{" "}
          <a href={waHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-slate-900 underline">
            <WhatsappIcon className="size-4" />
            Écrivez-nous sur WhatsApp
          </a>
        </p>
      )}
    </div>
  );
}

function OrderSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-6 lg:py-10" aria-busy="true">
      <div className="h-8 w-48 animate-pulse rounded bg-slate-200" />
      <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
      <div className="h-96 animate-pulse rounded-2xl bg-slate-100" />
    </div>
  );
}

export default function OrderPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <Suspense fallback={<OrderSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
