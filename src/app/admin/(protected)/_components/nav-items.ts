// Entrées du menu de l'administration (source unique : menu latéral + menu mobile).
import {
  ChartColumn,
  LayoutDashboard,
  MessageCircle,
  Package,
  Settings,
  ShoppingBag,
  Tags,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import { DEMO_HIDDEN_ADMIN_PATHS } from "@/lib/demo-stage";

export type AdminNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { href: "/admin", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/admin/produits", label: "Produits", icon: Package },
  { href: "/admin/commandes", label: "Commandes", icon: ShoppingBag },
  { href: "/admin/categories", label: "Catégories", icon: Tags },
  { href: "/admin/whatsapp", label: "WhatsApp", icon: MessageCircle },
  { href: "/admin/statistiques", label: "Statistiques", icon: ChartColumn },
  { href: "/admin/parametres", label: "Paramètres", icon: Settings },
  { href: "/admin/compte", label: "Mon compte", icon: UserCog },
];

/** Entrées du menu ; `demo` (mode présentation client) retire Commandes et Statistiques. */
export function adminNavItems(demo: boolean): AdminNavItem[] {
  return demo ? ADMIN_NAV_ITEMS.filter((item) => !(DEMO_HIDDEN_ADMIN_PATHS as readonly string[]).includes(item.href)) : ADMIN_NAV_ITEMS;
}

/** Le tableau de bord n'est actif que sur /admin exactement ; les autres sur leurs sous-pages aussi. */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}
