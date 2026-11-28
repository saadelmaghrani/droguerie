"use client";

// Meta (Facebook) Pixels — site public uniquement (monté par app/(site)/layout.tsx, jamais dans /admin).
// Rendu seulement si au moins un Pixel actif et valide est activé dans les Paramètres : sinon rien n'est chargé.
// PLUSIEURS Pixels : le script fbevents.js est ajouté UNE fois, chaque Pixel est initialisé UNE fois
// (fbq("init", id)), et chaque fbq("track", …) est envoyé par Meta à TOUS les Pixels initialisés
// (une requête par Pixel, pas de doublon).
//
// Événements envoyés :
//   - PageView    : à l'arrivée (envoyé par nous), puis à chaque changement d'adresse SANS rechargement envoyé
//                   par le script de Meta lui-même (il surveille history.pushState / replaceState). Indispensable :
//                   fbevents.js IGNORE un 2e PageView manuel pour un même Pixel tant qu'il n'a pas vu le changement
//                   de page (vérifié dans le script et en navigateur) ;
//   - ViewContent : ouverture d'une fiche produit (<PixelViewContent />) ;
//   - Lead        : clic sur un bouton/lien WhatsApp (fiche, barre mobile, accueil, pied de page…) — UN seul
//                   événement par clic (plus de « Contact »), avec `eventID` unique et garde-fou anti-doublon ;
//                   paramètres : method « whatsapp », page, et le produit si le clic a lieu sur sa fiche.
// Comme pour nos statistiques, « Ne pas me suivre » (Do Not Track / GPC) est respecté.
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { pixelEventId, shouldTrackLead, whatsappLeadParams, type PixelProduct } from "@/lib/meta-pixel";

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[][]; loaded: boolean; version: string; push: unknown; disablePushState?: boolean };
type PixelWindow = Window & { fbq?: Fbq; _fbq?: Fbq; __pixelQueue?: unknown[][]; __pixelInit?: Set<string> };

function optedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

/** Produit de la fiche affichée (renseigné par <PixelViewContent />, effacé en la quittant). */
let currentProduct: PixelProduct | null = null;

/**
 * Envoie un événement ; s'il arrive avant le chargement du Pixel, il est mis en attente.
 * `eventId` : identifiant unique transmis à Meta (option `eventID`) pour dédoublonner.
 */
export function trackPixel(event: string, params?: Record<string, unknown>, eventId?: string) {
  const w = window as PixelWindow;
  const call = ["track", event, params ?? {}, ...(eventId ? [{ eventID: eventId }] : [])];
  if (w.fbq) w.fbq(...call);
  else (w.__pixelQueue ??= []).push(call);
}

/**
 * Code d'installation officiel de Meta, réécrit en TypeScript (file d'attente + script asynchrone), puis
 * initialisation de chaque Pixel PAS ENCORE initialisé (un Pixel ajouté entre deux pages l'est aussi).
 */
function installPixels(pixelIds: readonly string[]) {
  const w = window as PixelWindow;
  if (!w.fbq) createFbq(w);
  const initialized = (w.__pixelInit ??= new Set());
  for (const id of pixelIds) {
    if (initialized.has(id)) continue;
    initialized.add(id);
    // Pas de collecte automatique des boutons/formulaires de la page : seulement nos événements.
    w.fbq!("set", "autoConfig", false, id);
    w.fbq!("init", id);
  }
}

function createFbq(w: PixelWindow) {
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  // Pas de `disablePushState` : Meta envoie lui-même le PageView de chaque navigation interne (voir en-tête).
  w.fbq = fbq;
  w._fbq ??= fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
}

export function MetaPixel({ pixelIds }: { pixelIds: string[] }) {
  // Clé stable : l'effet ne se relance que si la liste change réellement (pas à chaque rendu).
  const pixelKey = pixelIds.join(",");
  const pathname = usePathname();
  const enabled = useRef<boolean | null>(null);
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    enabled.current ??= !optedOut();
    if (!enabled.current) return;
    installPixels(pixelKey.split(","));
    const w = window as PixelWindow;
    // PageView de l'ARRIVÉE seulement (une fois, même avec le double effet du mode développement de React) ;
    // les suivants sont envoyés par Meta à chaque changement d'adresse. Reçu par tous les Pixels initialisés.
    if (lastPath.current === null) w.fbq!("track", "PageView");
    lastPath.current = pathname;
    // Événements demandés avant l'installation (ex. ViewContent d'une fiche ouverte directement).
    for (const call of w.__pixelQueue?.splice(0) ?? []) w.fbq!(...call);
  }, [pixelKey, pathname]);

  // Clic WhatsApp → « Lead » (un seul par clic). Garde-fous : un même événement navigateur n'est compté qu'une
  // fois (WeakSet), et le même lien est ignoré pendant 1 s (double clic, toucher + clic).
  useEffect(() => {
    const seen = new WeakSet<Event>();
    let last: { href: string; at: number } | null = null;
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="https://wa.me/"]');
      if (!link || !enabled.current || seen.has(event)) return;
      seen.add(event);
      const now = Date.now();
      if (!shouldTrackLead(last, link.href, now)) return;
      last = { href: link.href, at: now };
      trackPixel("Lead", whatsappLeadParams(window.location.pathname, currentProduct), pixelEventId("lead"));
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);

  return null;
}

/** À placer sur la fiche produit : « ViewContent » à chaque produit affiché. */
export function PixelViewContent({ id, name, category }: { id: string; name: string; category: string }) {
  // Produit courant, pour les paramètres du « Lead » d'un clic WhatsApp sur cette fiche.
  useEffect(() => {
    const product = { path: window.location.pathname, id, name, category };
    currentProduct = product;
    return () => {
      if (currentProduct === product) currentProduct = null;
    };
  }, [id, name, category]);

  useEffect(() => {
    // Après le PageView de la même navigation (les effets de la page passent avant ceux de la mise en page).
    const timer = setTimeout(() => {
      if (!optedOut()) trackPixel("ViewContent", { content_ids: [id], content_name: name, content_category: category, content_type: "product" });
    }, 0);
    return () => clearTimeout(timer);
  }, [id, name, category]);
  return null;
}
