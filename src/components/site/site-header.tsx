// En-tête du site public (mobile d'abord) :
//   mobile  : ☰  Logo (ou nom)  .................. (👤) Catalogue
//             [ Rechercher un produit…          ]
//   ordinateur : Logo (ou nom)  [ Rechercher… ]   (👤) Accès client   Catalogue
// « Accès client » : WhatsApp du magasin (src/lib/client-access.ts) ; masqué sans numéro dans les Paramètres.
import Link from "next/link";
import { clientAccessLink } from "@/lib/client-access";
import { mediaUrl } from "@/lib/media";
import { ClientAccessIcon } from "./client-access-icon";
import type { PublicCategory, PublicSettings } from "@/server/catalogue/queries";
import { MobileMenu } from "./mobile-menu";
import { SearchBox } from "./search-box";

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
        <div className="ml-auto hidden w-full max-w-md md:block">
          <SearchBox />
        </div>
        <nav aria-label="Navigation principale" className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2 md:ml-0">
          {clientAccess && (
            // Mobile : pictogramme seul (cible 40 px) ; dès 1024 px : pictogramme + « Accès client ».
            <a
              href={clientAccess.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={clientAccess.ariaLabel}
              title={clientAccess.label}
              data-client-access
              className="inline-flex size-10 items-center justify-center gap-2 rounded-full text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] lg:w-auto lg:px-3"
            >
              <ClientAccessIcon className="size-5 shrink-0" />
              <span className="hidden text-sm font-medium whitespace-nowrap lg:inline" aria-hidden>
                {clientAccess.label}
              </span>
            </a>
          )}
          <Link
            href="/produits"
            className="inline-flex h-10 items-center rounded-full bg-[var(--brand)] px-4 text-sm font-medium text-[var(--brand-foreground)] shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
          >
            Catalogue
          </Link>
        </nav>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-2.5 md:hidden">
        <SearchBox />
      </div>
    </header>
  );
}
