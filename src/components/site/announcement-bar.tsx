"use client";

// Bandeau d'annonce tout en haut du site : fond et texte choisis dans Paramètres, un message à la fois,
// flèches < et > (si plusieurs messages) et défilement automatique facultatif (pause au survol / au clavier,
// jamais animé si le visiteur a demandé « réduire les animations »). Aucun message actif : rien n'est affiché.
// Le message est un lien seulement si l'admin en a renseigné un (adresse du site ou https).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PublicAnnouncements } from "@/server/catalogue/queries";

export function AnnouncementBar({ items, bgColor, textColor, rotationSeconds, preview = false }: PublicAnnouncements & { preview?: boolean }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const count = items.length;
  const current = count ? items[((index % count) + count) % count]! : null;
  const rootRef = useRef<HTMLDivElement>(null);

  const go = (delta: number) => setIndex((i) => (((i + delta) % count) + count) % count);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // Défilement automatique : minuterie relancée à chaque changement (un clic sur une flèche repart de zéro).
  useEffect(() => {
    if (count < 2 || rotationSeconds <= 0 || paused || reducedMotion) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % count), rotationSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [index, count, rotationSeconds, paused, reducedMotion]);

  if (!current) return null;
  const arrow =
    "inline-flex size-8 shrink-0 items-center justify-center rounded-full opacity-80 transition hover:bg-white/15 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-current";
  const textClass = "block text-center text-sm leading-snug font-medium text-balance";
  return (
    <div
      ref={rootRef}
      role="region"
      aria-roledescription="carrousel"
      aria-label="Annonces"
      data-announcement-bar={preview ? "preview" : ""}
      // Pas de couleur choisie : celles du site (variables posées par le layout du site public).
      style={{ backgroundColor: bgColor ?? "var(--brand)", color: textColor ?? "var(--brand-foreground)" }}
      className="relative z-50"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="mx-auto flex min-h-10 max-w-6xl items-center gap-1 px-2 py-1 sm:px-4">
        {count > 1 ? (
          <button type="button" aria-label="Annonce précédente" onClick={() => go(-1)} className={arrow} data-announcement-prev>
            <ChevronLeft className="size-5" aria-hidden />
          </button>
        ) : (
          <span className="size-8 shrink-0" aria-hidden />
        )}
        <div className="min-w-0 flex-1" aria-live={paused || rotationSeconds <= 0 ? "polite" : "off"} aria-atomic="true">
          {current.linkUrl ? (
            current.linkUrl.startsWith("/") ? (
              <Link href={current.linkUrl} className={`${textClass} underline-offset-2 hover:underline`} data-announcement-text>
                {current.text}
              </Link>
            ) : (
              <a href={current.linkUrl} rel="noopener noreferrer" className={`${textClass} underline-offset-2 hover:underline`} data-announcement-text>
                {current.text}
              </a>
            )
          ) : (
            <p className={textClass} data-announcement-text>
              {current.text}
            </p>
          )}
        </div>
        {count > 1 ? (
          <button type="button" aria-label="Annonce suivante" onClick={() => go(1)} className={arrow} data-announcement-next>
            <ChevronRight className="size-5" aria-hidden />
          </button>
        ) : (
          <span className="size-8 shrink-0" aria-hidden />
        )}
      </div>
    </div>
  );
}
