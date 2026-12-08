// En-tête du site public (mobile d'abord) :
//   mobile  : ☰  Logo (ou nom)  ............. 🔍  Catalogue
//   ordinateur : Logo (ou nom)  ............. 🔍  Catalogue
// 🔍 : recherche repliée par défaut, ouverte au clic (header-search.tsx) — dans la barre sur ordinateur,
// sous la barre sur mobile.
// « Accès client » (WhatsApp du magasin, src/lib/client-access.ts) : plus dans la barre, seulement dans le menu ☰ mobile.
import Link from "next/link";
import { clientAccessLink } from "@/lib/client-access";
import { mediaUrl } from "@/lib/media";
import type { PublicCategory, PublicSettings } from "@/server/catalogue/queries";
import { MobileMenu } from "./mobile-menu";
import { HeaderSearch } from "./header-search";

export function SiteHeader({ settings, categories }: { settings: PublicSettings; categories: PublicCategory[] }) {
  const clientAccess = clientAccessLink(settings);
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur supports-backdrop-filter:bg-white/85">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5 sm:gap-4">
        <MobileMenu storeName={settings.storeName} categories={categories} clientAccess={clientAccess} />
        <Link
          href="/"
          className="flex min-w-0 shrink items-center rounded-lg py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
        >
          {settings.logoKey ? (
            // Le logo remplace le nom (alt = nom du magasin pour les lecteurs d'écran et Google).
            // Hauteur fixe + largeur automatique : un logo large ou carré garde ses proportions.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={mediaUrl(settings.logoKey, 256)}
              srcSet={`${mediaUrl(settings.logoKey, 256)} 256w, ${mediaUrl(settings.logoKey, 512)} 512w`}
              sizes="200px"
              alt={settings.storeName}
              className="h-8 w-auto max-w-[40vw] object-contain object-left sm:h-10 sm:max-w-[200px]"
            />
          ) : (
            <span className="truncate text-lg font-semibold tracking-tight text-slate-900">{settings.storeName}</span>
          )}
        </Link>
        <nav aria-label="Navigation principale" className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <HeaderSearch />
          <Link
            href="/produits"
            className="inline-flex h-10 items-center rounded-full bg-[var(--brand)] px-4 text-sm font-medium text-[var(--brand-foreground)] shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
          >
            Catalogue
          </Link>
        </nav>
      </div>
    </header>
  );
}
