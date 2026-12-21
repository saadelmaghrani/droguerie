// Mise en page du SITE PUBLIC (groupe de routes « (site) » : n'apparaît pas dans l'URL).
// Les données viennent de lectures mises en cache (src/server/catalogue/queries.ts) ;
// connection() : rendu à la demande, jamais pendant la compilation (la base n'y est pas accessible).
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense, type CSSProperties } from "react";
import { AnnouncementBar } from "@/components/site/announcement-bar";
import { ImageSearchProvider } from "@/components/site/image-search";
import { isAiConfigured, isAiFeatureEnabled } from "@/server/ai/client";
import { AnalyticsTracker } from "@/components/site/analytics-tracker";
import { MetaPixel } from "@/components/site/meta-pixel";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { readableTextColor } from "@/lib/color";
import { priceMention } from "@/lib/price";
import { faviconIcons } from "@/lib/favicon";
import { DEFAULT_FAVICON_VERSION } from "@/server/media/default-favicon";
import { siteUrl } from "@/lib/site-url";
import { getPublicAnnouncements, getPublicCategories, getPublicSettings } from "@/server/catalogue/queries";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const [s, categories] = await Promise.all([getPublicSettings(), getPublicCategories()]);
  const total = categories.reduce((n, c) => n + c.productCount, 0);
  const priced = categories.reduce((n, c) => n + c.pricedCount, 0);
  return {
    // Adresse de base : rend absolues les images de partage (Facebook, WhatsApp…).
    metadataBase: siteUrl() ?? undefined,
    title: { default: s.seoTitle ?? s.storeName, template: `%s · ${s.storeName}` },
    description: s.seoDescription ?? `Catalogue de ${s.storeName}. ${priceMention(priced, total)}`,
    openGraph: { siteName: s.storeName, locale: "fr_MA", type: "website" },
    // Favicon des Paramètres (adresse propre à chaque envoi : visible dès la page suivante).
    icons: faviconIcons(s.faviconKey, DEFAULT_FAVICON_VERSION),
  };
}

async function SiteShell({ children }: { children: React.ReactNode }) {
  await connection();
  const [settings, categories, announcements, imageSearch] = await Promise.all([
    getPublicSettings(),
    getPublicCategories(),
    getPublicAnnouncements(),
    // Recherche par image : bouton caméra seulement si l'IA est activée ET configurée (sinon le site est inchangé).
    Promise.all([isAiFeatureEnabled(), isAiConfigured()]).then(([on, ok]) => on && ok, () => false),
  ]);
  // Couleur principale choisie dans les Paramètres, texte lisible calculé (contraste WCAG).
  const brand = { "--brand": settings.primaryColor, "--brand-foreground": readableTextColor(settings.primaryColor) } as CSSProperties;
  return (
    <ImageSearchProvider enabled={imageSearch}>
    <div style={brand} className="flex min-h-screen flex-col bg-white text-slate-900">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:shadow">
        Aller au contenu
      </a>
      {/* Bandeau d'annonce (Paramètres › Bandeau d'annonce) : absent si aucun message actif. */}
      {announcements.items.length > 0 && <AnnouncementBar {...announcements} />}
      <SiteHeader settings={settings} categories={categories} />
      <main id="contenu" className="flex-1">{children}</main>
      <SiteFooter settings={settings} categories={categories} />
      <AnalyticsTracker />
      {/* Pixels Meta : rien n'est chargé si aucun Pixel actif et valide n'est activé dans les Paramètres. */}
      {settings.metaPixelIds.length > 0 && <MetaPixel pixelIds={settings.metaPixelIds} />}
    </div>
    </ImageSearchProvider>
  );
}

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" aria-busy="true" />}>
      <SiteShell>{children}</SiteShell>
    </Suspense>
  );
}
