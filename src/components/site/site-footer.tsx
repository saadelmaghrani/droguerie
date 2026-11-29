// Pied de page : nom du magasin, adresse (lien Google Maps) / téléphone / email, catégories, horaires d'ouverture,
// réseaux sociaux, contact WhatsApp. Un champ vide dans les Paramètres = information masquée.
// Mobile : blocs empilés et séparés par un filet, même rythme partout (titres → contenu : 12 px ; lignes : 10 px ;
// icônes 16 px alignées sur la 1re ligne de texte). Sous la barre WhatsApp fixe des fiches produit, le bas du pied
// de page reçoit une marge (data-site-footer, voir globals.css).
import Link from "next/link";
import { ArrowRight, Clock, Mail, MapPin, Phone } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SOCIAL_NETWORKS, type SocialNetwork } from "@/lib/external-links";
import { parseOpeningHours } from "@/lib/opening-hours";
import { formatPhone, whatsappUrl } from "@/lib/phone";
import { addressLines } from "@/lib/store-address";
import type { PublicCategory, PublicSettings } from "@/server/catalogue/queries";
import { SOCIAL_ICONS } from "./social-icons";
import { WhatsappIcon } from "./whatsapp-icon";

/** Catégories listées dans le pied de page ; au-delà, un lien « Toutes les catégories » vers le catalogue. */
const FOOTER_CATEGORY_LIMIT = 5;

/** Colonnes sur grand écran selon le nombre de blocs affichés (classes écrites en entier pour Tailwind). */
const LG_COLUMNS: Record<number, string> = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

/** Bloc : sur mobile, filet de séparation et marges égales ; dès 640 px, grille sans filet. */
const SECTION =
  "grid content-start gap-3 py-6 first:pt-0 last:pb-0 max-sm:border-t max-sm:border-slate-200 max-sm:first:border-t-0 sm:py-0";
const TITLE = "text-base font-semibold text-slate-900";
/** Espacement vertical commun à toutes les listes (coordonnées, catégories, horaires). */
const LIST_GAP = "gap-y-2.5 sm:gap-y-2";
const LINK_FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]";

export function SiteFooter({ settings, categories }: { settings: PublicSettings; categories: PublicCategory[] }) {
  // Peu de catégories (6 ou moins) : toutes affichées, pas de lien « voir tout » qui ne cacherait qu'une ligne.
  const footerCategories = categories.length > FOOTER_CATEGORY_LIMIT + 1 ? categories.slice(0, FOOTER_CATEGORY_LIMIT) : categories;
  const moreCount = categories.length - footerCategories.length;
  // Seuls les réseaux dont le lien est renseigné (vide = masqué).
  const socials = (Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]).filter((k) => settings.socialLinks[k]?.trim());
  // Horaires / adresse vides dans les Paramètres → masqués (aucun texte inventé).
  const hours = parseOpeningHours(settings.openingHours);
  const address = addressLines(settings.address);
  const hasContact = address.length > 0 || settings.mapsUrl || settings.phone || settings.email;
  const columns = 2 + (categories.length > 0 ? 1 : 0) + (hours.length > 0 ? 1 : 0);
  return (
    <footer data-site-footer className="mt-16 border-t border-slate-200 bg-slate-50">
      <div className={`mx-auto grid max-w-6xl px-4 py-8 sm:grid-cols-2 sm:gap-8 sm:py-10 ${LG_COLUMNS[columns]}`}>
        <section className={SECTION}>
          <h2 className={TITLE}>{settings.storeName}</h2>
          {hasContact && (
            <ul className={`grid ${LIST_GAP} text-sm text-slate-600`}>
              {(address.length > 0 || settings.mapsUrl) && (
                <IconItem icon={MapPin}>
                  {settings.mapsUrl ? (
                    <a href={settings.mapsUrl} target="_blank" rel="noopener noreferrer" className={`break-words underline-offset-4 hover:underline ${LINK_FOCUS}`}>
                      {address.length > 0 ? <AddressText lines={address} /> : "Voir sur Google Maps"}
                      <span className="sr-only"> (Google Maps, nouvel onglet)</span>
                    </a>
                  ) : (
                    <address className="break-words not-italic">
                      <AddressText lines={address} />
                    </address>
                  )}
                </IconItem>
              )}
              {settings.phone && (
                <IconItem icon={Phone}>
                  <a href={`tel:+${settings.phone}`} className={`tabular-nums hover:underline ${LINK_FOCUS}`}>
                    {formatPhone(settings.phone)}
                  </a>
                </IconItem>
              )}
              {settings.email && (
                <IconItem icon={Mail}>
                  <a href={`mailto:${settings.email}`} className={`break-all hover:underline ${LINK_FOCUS}`}>
                    {settings.email}
                  </a>
                </IconItem>
              )}
            </ul>
          )}
        </section>

        {categories.length > 0 && (
          <section className={SECTION}>
            <h2 className={TITLE}>Catégories</h2>
            {/* Mobile : 2 colonnes (pied de page moins haut) ; dès 640 px : 1 colonne dans sa propre colonne. */}
            <ul className={`grid grid-cols-2 gap-x-4 ${LIST_GAP} text-sm sm:grid-cols-1`}>
              {footerCategories.map((c) => (
                <li key={c.id} className="min-w-0">
                  <Link href={`/categories/${c.slug}`} className={`block truncate text-slate-600 hover:text-slate-900 hover:underline ${LINK_FOCUS}`}>
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
            {moreCount > 0 && (
              <Link href="/produits" className={`inline-flex w-fit items-center gap-1 text-sm font-medium text-slate-900 underline-offset-4 hover:underline ${LINK_FOCUS}`}>
                Toutes les catégories ({categories.length})
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            )}
          </section>
        )}

        {hours.length > 0 && (
          <section className={SECTION} aria-labelledby="footer-hours">
            <h2 id="footer-hours" className={TITLE}>
              Horaires d&apos;ouverture
            </h2>
            {/* Jours et heures en 2 colonnes serrées (la 1re prend la largeur du jour le plus long) : pas de grand
                vide au milieu sur mobile. Une ligne sans « : » (« Dimanche fermé ») occupe les 2 colonnes. */}
            <div className="flex items-start gap-2.5 text-sm text-slate-600">
              <Clock className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />
              <ul className={`grid min-w-0 flex-1 grid-cols-[auto_1fr] gap-x-4 ${LIST_GAP}`}>
                {hours.map((line, i) =>
                  line.hours ? (
                    <li key={i} className="col-span-2 grid grid-cols-subgrid">
                      <span>{line.label}</span>
                      <span className="font-medium tabular-nums text-slate-800">{line.hours}</span>
                    </li>
                  ) : (
                    <li key={i} className="col-span-2">
                      {line.label}
                    </li>
                  ),
                )}
              </ul>
            </div>
          </section>
        )}

        <section className={SECTION}>
          <h2 className={TITLE}>Nous contacter</h2>
          <p className="text-sm text-slate-600">Prix, disponibilité et commandes : directement sur WhatsApp.</p>
          {settings.defaultWhatsapp && (
            <a
              href={whatsappUrl(settings.defaultWhatsapp, `Bonjour ${settings.storeName}, j'ai une question.`)}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 text-[0.9375rem] font-semibold text-slate-900 shadow-sm hover:bg-[#1ebe5b] sm:h-11 sm:w-fit sm:text-sm ${LINK_FOCUS}`}
            >
              <WhatsappIcon className="size-5 shrink-0" />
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
                      className={`inline-flex size-10 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 ${LINK_FOCUS}`}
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
      <p className="border-t border-slate-200 px-4 py-4 text-center text-xs leading-relaxed text-slate-500">
        {settings.storeName} · Une question, un prix, une disponibilité ? Écrivez-nous sur WhatsApp.
      </p>
    </footer>
  );
}

/** Ligne icône + texte : icône 16 px centrée sur la 1re ligne (texte 14/20 px), écart identique partout. */
function IconItem({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </li>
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
