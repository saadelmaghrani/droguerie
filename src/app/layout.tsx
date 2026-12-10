import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { faviconIcons } from "@/lib/favicon";
import { DEFAULT_FAVICON_VERSION } from "@/server/media/default-favicon";
import "./globals.css";

// La variable CSS doit s'appeler --font-sans : c'est le nom attendu par le thème
// shadcn/ui dans globals.css (@theme inline → font-sans utilise var(--font-sans)).
const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

// Police à chasse fixe : utilisée seulement dans quelques écrans de l'admin (font-mono). Pas de préchargement :
// le navigateur ne la télécharge que si une page l'affiche (le site public ne la charge plus).
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  title: "Droguerie",
  description: "Catalogue de produits de la droguerie.",
  // Pages hors site public et admin (ex. page introuvable) : /favicon.ico, qui suit lui aussi les Paramètres.
  icons: faviconIcons(null, DEFAULT_FAVICON_VERSION),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="fr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
