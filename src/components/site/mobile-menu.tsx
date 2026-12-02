// Menu mobile : catégories et liens principaux dans un panneau latéral.
// Rendu SERVEUR (liens, pictogrammes) : le navigateur ne reçoit que le bouton ☰ (mobile-menu-button.tsx) ; le
// panneau est chargé à la première ouverture.
import Link from "next/link";
import { House, LayoutGrid } from "lucide-react";
import { CategoryIcon, type IconKey } from "@/lib/category-icons";
import type { ClientAccessLink } from "@/lib/client-access";
import { ClientAccessIcon } from "./client-access-icon";
import { MobileMenuButton } from "./mobile-menu-button";

type MenuCategory = { slug: string; name: string; productCount: number; icon: IconKey };

export function MobileMenu({ storeName, categories, clientAccess }: { storeName: string; categories: MenuCategory[]; clientAccess: ClientAccessLink | null }) {
  return (
    <MobileMenuButton storeName={storeName}>
        <nav aria-label="Menu principal" className="px-3 py-3">
          <ul className="grid gap-0.5">
            <li>
              <Link href="/" className="flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium text-slate-900 hover:bg-slate-100">
                <House className="size-5 text-[var(--brand)]" aria-hidden strokeWidth={1.75} />
                Accueil
              </Link>
            </li>
            <li>
              <Link href="/produits" className="flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium text-slate-900 hover:bg-slate-100">
                <LayoutGrid className="size-5 text-[var(--brand)]" aria-hidden strokeWidth={1.75} />
                Tous les produits
              </Link>
            </li>
            {clientAccess && (
              <li>
                <a
                  href={clientAccess.href}
                  target="_blank"
                  rel="noopener noreferrer"
                 
                  aria-label={clientAccess.ariaLabel}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium text-slate-900 hover:bg-slate-100"
                >
                  <ClientAccessIcon className="size-5 text-[var(--brand)]" />
                  {clientAccess.label}
                </a>
              </li>
            )}
          </ul>
          {categories.length > 0 && (
            <>
              <p className="mt-4 px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Catégories</p>
              <ul className="grid gap-0.5">
                {categories.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/categories/${c.slug}`} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-slate-800 hover:bg-slate-100">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                        <CategoryIcon icon={c.icon} className="size-5 text-[var(--brand)]" />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className="text-xs text-slate-500 tabular-nums">{c.productCount}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </nav>
    </MobileMenuButton>
  );
}
