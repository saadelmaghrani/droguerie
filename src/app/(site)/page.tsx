// Accueil : bannière + recherche, puis catégories / produits plus vendus / nouveautés dans l'ordre choisi
// dans Paramètres › Page d'accueil, puis contact WhatsApp.
// Chaque bloc vide (texte non renseigné, aucun produit) est masqué.
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowRight } from "lucide-react";
import { CategoryTiles } from "@/components/site/category-tiles";
import { ProductGrid } from "@/components/site/product-card";
import { SearchBox } from "@/components/site/search-box";
import { WhatsappIcon } from "@/components/site/whatsapp-icon";
import { HOME_SECTION_INFO, type HomeSection } from "@/lib/home-sections";
import { mediaSrcSet, mediaUrl } from "@/lib/media";
import { whatsappUrl } from "@/lib/phone";
import {
  getFeaturedProducts,
  getNewArrivals,
  getPublicCategories,
  getPublicSettings,
} from "@/server/catalogue/queries";

function SectionTitle({ title, href, linkLabel }: { title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{title}</h2>
      {href && (
        <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-slate-700 hover:text-slate-900 hover:underline">
          {linkLabel}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}

async function HomeContent() {
  await connection();
  const [settings, categories, featured, newest] = await Promise.all([
    getPublicSettings(),
    getPublicCategories(),
    getFeaturedProducts(8),
    getNewArrivals(8),
  ]);
  const showFeatured = settings.showFeatured && featured.length > 0;
  const showNew = settings.showNewArrivals && newest.length > 0;
  // Catégories : activées dans Paramètres ET au moins une catégorie visible avec des produits publiés.
  const showCategories = settings.showCategories && categories.length > 0;
  const shown: Record<HomeSection, boolean> = { categories: showCategories, featured: showFeatured, newArrivals: showNew };
  const visibleSections = settings.homeSectionsOrder.filter((id) => shown[id]);
  // Images chargées tout de suite : seulement celles de la 1re section (juste sous la bannière). Les sections
  // suivantes sont sous le premier écran : chargement différé.
  const firstSection = visibleSections[0];

  return (
    <>
      {/* Bannière */}
      <section className="relative isolate overflow-hidden bg-slate-900 text-white">
        {settings.heroImageKey && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mediaUrl(settings.heroImageKey, 1600)}
            srcSet={mediaSrcSet(settings.heroImageKey, "hero")}
            sizes="100vw"
            alt=""
            fetchPriority="high"
            className="absolute inset-0 -z-20 size-full object-cover"
          />
        )}
        {/* Image à pleine opacité, couleurs d'origine (aucun filtre) ; seul un dégradé sombre LOCALISÉ sous la colonne
            de texte (gauche, alignée sur le contenu : 43rem = marge + largeur du titre) assure la lisibilité du
            texte blanc (contraste mesuré ≥ 4,5:1 même sur une photo à fond blanc), puis s'efface vers la droite.
            Mobile : le texte occupe toute la largeur, le voile (léger) aussi. */}
        {settings.heroImageKey && (
          <div
            className="absolute inset-y-0 left-0 -z-10 w-full bg-[linear-gradient(180deg,rgb(2_6_23/0.55),rgb(2_6_23/0.62))] sm:w-[calc(max(0px,(100vw-72rem)/2)+43rem+14rem)] sm:bg-[linear-gradient(90deg,rgb(2_6_23/0.6)_calc(100%-14rem),rgb(2_6_23/0.3)_calc(100%-7rem),transparent)]"
            aria-hidden
            data-hero-scrim
          />
        )}
        {!settings.heroImageKey && <div className="absolute inset-0 -z-10 bg-[var(--brand)] opacity-90" aria-hidden />}
        <div className="mx-auto grid max-w-6xl gap-5 px-4 py-12 sm:py-20">
          <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance [text-shadow:0_1px_3px_rgb(0_0_0/0.35)] sm:text-5xl">
            {settings.heroTitle ?? settings.storeName}
          </h1>
          {settings.heroSubtitle && <p className="max-w-xl text-base text-white/90 [text-shadow:0_1px_2px_rgb(0_0_0/0.4)] sm:text-lg">{settings.heroSubtitle}</p>}
          <div className="grid max-w-xl gap-3 text-slate-900">
            <SearchBox size="lg" placeholder="Que recherchez-vous ? (ex. peinture, éponge…)" />
          </div>
          {settings.heroCtaLabel && (
            <Link
              href="/produits"
              className="inline-flex h-11 w-fit items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-slate-900 shadow-sm hover:bg-slate-100"
            >
              {settings.heroCtaLabel}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-10">
        {/* Sections dans l'ordre choisi (Paramètres › Page d'accueil) ; activées ET non vides seulement. */}
        {visibleSections.map((id) =>
          id === "categories" ? (
            <section key={id} aria-labelledby="cats">
              <h2 id="cats" className="mb-4 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">Nos catégories</h2>
              <CategoryTiles categories={categories} eager={firstSection === "categories"} />
            </section>
          ) : id === "featured" ? (
            <section key={id}>
              <SectionTitle title={HOME_SECTION_INFO.featured.label} href="/produits" linkLabel="Tout voir" />
              <ProductGrid products={featured} priorityCount={id === firstSection ? 2 : 0} />
            </section>
          ) : (
            <section key={id}>
              <SectionTitle title="Nouveautés" href="/produits" linkLabel="Tout le catalogue" />
              <ProductGrid products={newest} priorityCount={id === firstSection ? 2 : 0} />
            </section>
          ),
        )}

        {categories.length === 0 && (
          <p className="rounded-2xl bg-slate-50 p-8 text-center text-slate-600">Le catalogue est en cours de préparation. Revenez bientôt !</p>
        )}

        {settings.defaultWhatsapp && (
          <section className="grid gap-4 rounded-3xl bg-slate-50 p-6 ring-1 ring-slate-200 sm:grid-cols-[1fr_auto] sm:items-center sm:p-8">
            <div className="grid gap-1">
              <h2 className="text-lg font-semibold text-slate-900">Un prix, une disponibilité, un conseil ?</h2>
              <p className="text-sm text-slate-600">Écrivez-nous directement sur WhatsApp, nous vous répondons rapidement.</p>
            </div>
            <a
              href={whatsappUrl(settings.defaultWhatsapp, `Bonjour ${settings.storeName}, j'ai une question.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 font-semibold text-slate-900 shadow-sm hover:bg-[#1ebe5b]"
            >
              <WhatsappIcon className="size-5" />
              Écrire sur WhatsApp
            </a>
          </section>
        )}
      </div>
    </>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true">
      <div className="h-72 animate-pulse bg-slate-200" />
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3 px-4 py-10 sm:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => <div key={i} className="aspect-square animate-pulse rounded-2xl bg-slate-100" />)}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}
