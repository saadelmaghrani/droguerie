// Paramètres du magasin : une seule ligne (id = 1) dans store_settings.
import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/prisma";
import { DEFAULT_PRIMARY_COLOR } from "@/lib/color";
import { formatPhone } from "@/lib/phone";
import { normalizeHomeOrder, type HomeSection } from "@/lib/home-sections";
import { normalizePixelList, type MetaPixelEntry } from "@/lib/meta-pixel";
import type { SocialNetwork } from "@/lib/external-links";

export type SocialLinks = Partial<Record<SocialNetwork, string>>;

/** Données enregistrées (null = champ vide → bloc masqué sur le site). */
export type StoreSettingsData = {
  storeName: string;
  primaryColor: string;
  heroTitle: string | null;
  heroSubtitle: string | null;
  heroCtaLabel: string | null;
  phone: string | null;
  email: string | null;
  /** Horaires d'ouverture, une ligne par plage (pied de page ; null = bloc masqué). */
  /** Adresse du magasin (lignes séparées par \n) et lien Google Maps cliquable ; null = masqué. */
  address: string | null;
  mapsUrl: string | null;
  openingHours: string | null;
  socialLinks: SocialLinks;
  seoTitle: string | null;
  seoDescription: string | null;
  /** Modèle du message WhatsApp (null = message par défaut). */
  whatsappMessageTemplate: string | null;
  showFeatured: boolean;
  showNewArrivals: boolean;
  showCategories: boolean;
  /** Ordre des sections sous la bannière (toujours complet : voir normalizeHomeOrder). */
  homeSectionsOrder: HomeSection[];
  /** Interrupteur général du Pixel Meta. */
  metaPixelEnabled: boolean;
  /** Pixels Meta (identifiant, libellé, actif) : voir src/lib/meta-pixel.ts. */
  metaPixels: MetaPixelEntry[];
};

/** Valeurs affichées dans le formulaire (chaînes vides au lieu de null). */
export type StoreSettingsFormValues = {
  [K in Exclude<keyof StoreSettingsData, "socialLinks" | "showFeatured" | "showNewArrivals" | "showCategories" | "homeSectionsOrder" | "metaPixelEnabled" | "metaPixels">]: string;
} & {
  facebook: string;
  instagram: string;
  tiktok: string;
  showFeatured: boolean;
  showNewArrivals: boolean;
  showCategories: boolean;
  homeSectionsOrder: HomeSection[];
  metaPixelEnabled: boolean;
  metaPixels: MetaPixelEntry[];
};

const SINGLETON_ID = 1;

/** Lit les paramètres ; crée la ligne avec des valeurs neutres si elle n'existe pas encore.
 *  Lecture simple (1 requête) ; l'upsert (transaction) n'a lieu qu'une fois, à la toute première lecture.
 *  cache() : une seule lecture par rendu, même si plusieurs composants l'appellent. */
export const getStoreSettings = cache(async (): Promise<StoreSettingsData & { updatedAt: Date; logoKey: string | null; faviconKey: string | null; heroImageKeys: string[] }> => {
  const row =
    (await prisma.storeSettings.findUnique({ where: { id: SINGLETON_ID } })) ??
    (await prisma.storeSettings.upsert({
      where: { id: SINGLETON_ID },
      update: {},
      create: { id: SINGLETON_ID, storeName: "Droguerie", primaryColor: DEFAULT_PRIMARY_COLOR },
    }));
  const social = (row.socialLinks ?? {}) as SocialLinks;
  return {
    storeName: row.storeName,
    primaryColor: row.primaryColor,
    heroTitle: row.heroTitle,
    heroSubtitle: row.heroSubtitle,
    heroCtaLabel: row.heroCtaLabel,
    phone: row.phone,
    email: row.email,
    address: row.address,
    mapsUrl: row.mapsUrl,
    openingHours: row.openingHours,
    socialLinks: { facebook: social.facebook, instagram: social.instagram, tiktok: social.tiktok },
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    whatsappMessageTemplate: row.whatsappMessageTemplate,
    showFeatured: row.showFeatured,
    showNewArrivals: row.showNewArrivals,
    showCategories: row.showCategories,
    homeSectionsOrder: normalizeHomeOrder(row.homeSectionsOrder),
    metaPixelEnabled: row.metaPixelEnabled,
    metaPixels: normalizePixelList(row.metaPixels),
    updatedAt: row.updatedAt,
    logoKey: row.logoKey,
    faviconKey: row.faviconKey,
    heroImageKeys: row.heroImageKeys,
  };
});

export function toFormValues(s: StoreSettingsData): StoreSettingsFormValues {
  const text = (v: string | null) => v ?? "";
  return {
    storeName: s.storeName,
    primaryColor: s.primaryColor,
    heroTitle: text(s.heroTitle),
    heroSubtitle: text(s.heroSubtitle),
    heroCtaLabel: text(s.heroCtaLabel),
    phone: s.phone ? formatPhone(s.phone) : "",
    email: text(s.email),
    address: text(s.address),
    mapsUrl: text(s.mapsUrl),
    openingHours: text(s.openingHours),
    facebook: s.socialLinks.facebook ?? "",
    instagram: s.socialLinks.instagram ?? "",
    tiktok: s.socialLinks.tiktok ?? "",
    seoTitle: text(s.seoTitle),
    seoDescription: text(s.seoDescription),
    whatsappMessageTemplate: text(s.whatsappMessageTemplate),
    showFeatured: s.showFeatured,
    showNewArrivals: s.showNewArrivals,
    showCategories: s.showCategories,
    homeSectionsOrder: s.homeSectionsOrder,
    metaPixelEnabled: s.metaPixelEnabled,
    metaPixels: s.metaPixels,
  };
}

/** Images enregistrées (logo, favicon, bannière) : état lu DANS la transaction, avant l'écriture. */
export type StoreImageState = { logoKey: string | null; faviconKey: string | null; heroImageKeys: string[] };
/** Changements d'images (absents : inchangés). */
export type StoreImageChanges = { logoKey?: string | null; faviconKey?: string | null; heroImageKeys?: string[] };

/** Les images de la bannière ont changé entre l'ouverture du formulaire et l'enregistrement (autre onglet…). */
export class StaleStoreImagesError extends Error {
  constructor() {
    super("Images de la bannière modifiées entre-temps.");
  }
}

/**
 * Enregistre les paramètres et les images en UNE transaction :
 *  1. ligne verrouillée (SELECT … FOR UPDATE) : deux enregistrements simultanés ne se mélangent pas ;
 *  2. les images réutilisées (`keptHeroKeys`) doivent toujours exister, sinon annulation (StaleStoreImagesError) ;
 *  3. écriture de tous les champs + clés d'images.
 * Toute erreur annule l'ensemble (rien de partiel en base). Renvoie l'état d'avant : l'appelant supprime les
 * fichiers devenus inutiles SEULEMENT après la validation (et ses nouveaux fichiers en cas d'échec).
 */
export async function updateStoreSettings(data: StoreSettingsData, images: StoreImageChanges = {}, keptHeroKeys: string[] = []): Promise<StoreImageState> {
  // Réseaux non renseignés : retirés de l'objet JSON.
  const socialLinks = Object.fromEntries(Object.entries(data.socialLinks).filter(([, url]) => Boolean(url)));
  const values = { ...data, socialLinks, ...images };
  return prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ logo_key: string | null; favicon_key: string | null; hero_image_keys: string[] }[]>`
      SELECT "logo_key", "favicon_key", "hero_image_keys" FROM "store_settings" WHERE "id" = ${SINGLETON_ID} FOR UPDATE`;
    const previous: StoreImageState = { logoKey: row?.logo_key ?? null, faviconKey: row?.favicon_key ?? null, heroImageKeys: row?.hero_image_keys ?? [] };
    if (keptHeroKeys.some((key) => !previous.heroImageKeys.includes(key))) throw new StaleStoreImagesError();
    await tx.storeSettings.upsert({
      where: { id: SINGLETON_ID },
      update: values,
      create: { id: SINGLETON_ID, ...values },
    });
    return previous;
  });
}
