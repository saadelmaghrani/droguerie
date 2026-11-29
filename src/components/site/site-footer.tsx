// Pied de page : nom du magasin, adresse (lien Google Maps) / téléphone / email, catégories, horaires d'ouverture, réseaux sociaux, contact WhatsApp.
// Un champ vide dans les Paramètres = information masquée.
import Link from "next/link";
import { ArrowRight, Clock, Mail, MapPin, Phone } from "lucide-react";
import { SOCIAL_NETWORKS, type SocialNetwork } from "@/lib/external-links";
import { parseOpeningHours } from "@/lib/opening-hours";
import { addressLines } from "@/lib/store-address";
import { formatPhone, whatsappUrl } from "@/lib/phone";
import type { PublicCategory, PublicSettings } from "@/server/catalogue/queries";
import { SOCIAL_ICONS } from "./social-icons";
import { WhatsappIcon } from "./whatsapp-icon";

/** Catégories listées dans le pied de page ; au-delà, un lien « Toutes les catégories » vers le catalogue. */
const FOOTER_CATEGORY_LIMIT = 5;

/** Colonnes sur grand écran selon le nombre de blocs affichés (classes écrites en entier pour Tailwind). */
const LG_COLUMNS: Record<number, string> = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

export function SiteFooter({ settings, categories }: { settings: PublicSettings; categories: PublicCategory[] }) {
  // Peu de catégories (6 ou moins) : toutes affichées, pas de lien « voir tout » qui ne cacherait qu'une ligne.
  const footerCategories = categories.length > FOOTER_CATEGORY_LIMIT + 1 ? categories.slice(0, FOOTER_CATEGORY_LIMIT) : categories;
  const moreCount = categories.length - footerCategories.length;
  // Seuls les réseaux dont le lien est renseigné (vide = masqué).
  const socials = (Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]).filter((k) => settings.socialLinks[k]?.trim());
  // Horaires vides dans les Paramètres → bloc masqué (aucun horaire inventé).
  const hours = parseOpeningHours(settings.openingHours);
  const address = addressLines(settings.address);
  const columns = 2 + (categories.length > 0 ? 1 : 0) + (hours.length > 0 ? 1 : 0);
  return (
    <footer className="mt-16 border-t border-slate-200 bg-slate-50">
      <div className={`mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 ${LG_COLUMNS[columns]}`}>
        <section className="grid content-start gap-3">
          <h2 className="text-base font-semibold text-slate-900">{settings.storeName}</h2>
          {(address.length > 0 || settings.mapsUrl || settings.phone || settings.email) && (
            <ul className="grid gap-2 text-sm text-slate-600">
              {(address.length > 0 || settings.mapsUrl) && (
                <li className="flex gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {settings.mapsUrl ? (
                    <a
                      href={settings.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 break-words underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
                    >
                      {address.length > 0 ? <AddressText lines={address} /> : "Voir sur Google Maps"}
                      <span className="sr-only"> (Google Maps, nouvel onglet)</span>
                    </a>
                  ) : (
                    <address className="min-w-0 break-words not-italic">
                      <AddressText lines={address} />
                    </address>
                  )}
                </li>
              )}
              {settings.phone && (
                <li className="flex gap-2">
                  <Phone className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <a href={`tel:+${settings.phone}`} className="hover:underline">{formatPhone(settings.phone)}</a>
                </li>
              )}
              {settings.email && (
                <li className="flex gap-2">
                  <Mail className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <a href={`mailto:${settings.email}`} className="break-all hover:underline">{settings.email}</a>
                </li>
              )}
            </ul>
          )}
        </section>

        {categories.length > 0 && (
          <section className="grid content-start gap-3">
            <h2 className="text-base font-semibold text-slate-900">Catégories</h2>
            {/* Mobile : 2 colonnes (footer moins haut) ; dès 640 px : 1 colonne dans sa propre colonne. */}
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-1 sm:gap-y-1.5">
              {footerCategories.map((c) => (
                <li key={c.id} className="min-w-0">
                  <Link href={`/categories/${c.slug}`} className="block truncate text-slate-600 hover:text-slate-900 hover:underline">{c.name}</Link>
                </li>
              ))}
            </ul>
            {moreCount > 0 && (
              <Link
                href="/produits"
                className="inline-flex w-fit items-center gap-1 text-sm font-medium text-slate-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
              >
                Toutes les catégories ({categories.length})
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            )}
          </section>
        )}

        {hours.length > 0 && (
          <section className="grid content-start gap-3" aria-labelledby="footer-hours">
            <h2 id="footer-hours" className="text-base font-semibold text-slate-900">Horaires d&apos;ouverture</h2>
            <div className="flex gap-2 text-sm text-slate-600">
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
              <ul className="grid min-w-0 flex-1 gap-1.5">
                {hours.map((line, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-x-3">
                    <span>{line.label}</span>
                    {line.hours && <span className="font-medium tabular-nums text-slate-800">{line.hours}</span>}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <section className="grid content-start gap-3">
          <h2 className="text-base font-semibold text-slate-900">Nous contacter</h2>
          <p className="text-sm text-slate-600">Prix, disponibilité et commandes : directement sur WhatsApp.</p>
          {settings.defaultWhatsapp && (
            <a
              href={whatsappUrl(settings.defaultWhatsapp, `Bonjour ${settings.storeName}, j'ai une question.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 w-fit items-center gap-2 rounded-full bg-[#25D366] px-5 text-sm font-semibold text-slate-900 shadow-sm hover:bg-[#1ebe5b]"
            >
              <WhatsappIcon className="size-5" />
              Écrire sur WhatsApp
            </a>
          )}
          {socials.length > 0 && (
            <ul className="-ml-2 flex flex-wrap gap-1" aria-label="Réseaux sociaux">
              {socials.map((k) => {
                const Icon = SOCIAL_ICONS[k];
                const label = `${settings.storeName} sur ${SOCIAL_NETWORKS[k].label} (nouvel onglet)`;
                return (
                  <li key={k}>
                    <a
                      href={settings.socialLinks[k]}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                      title={SOCIAL_NETWORKS[k].label}
                      className="inline-flex size-10 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
                    >
                      <Icon className="size-5" />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      <p className="border-t border-slate-200 px-4 py-4 text-center text-xs text-slate-500">{settings.storeName} · Une question, un prix, une disponibilité ? Écrivez-nous sur WhatsApp.</p>
    </footer>
  );
}

/** Adresse sur plusieurs lignes (une par ligne saisie dans les Paramètres). */
function AddressText({ lines }: { lines: string[] }) {
  return lines.map((line, i) => (
    <span key={i} className="block">
      {line}
    </span>
  ));
}
