import type { Metadata } from "next";
import { connection } from "next/server";
import { faviconIcons } from "@/lib/favicon";
import { DEFAULT_FAVICON_VERSION } from "@/server/media/default-favicon";
import { getPublicSettings } from "@/server/catalogue/queries";

export async function generateMetadata(): Promise<Metadata> {
  await connection(); // Paramètres lus à la demande (jamais pendant le build)
  const { faviconKey } = await getPublicSettings();
  return {
    title: { template: "%s · Administration", default: "Administration" },
    // L'espace admin ne doit jamais apparaître dans Google.
    robots: { index: false, follow: false },
    // Même favicon que le site (Paramètres › Identité).
    icons: faviconIcons(faviconKey, DEFAULT_FAVICON_VERSION),
  };
}

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-full flex-1 bg-background text-foreground">{children}</div>;
}
