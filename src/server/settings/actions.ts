"use server";
// Action serveur des paramètres du magasin. Point d'entrée public : requireAdmin() en premier.
// Tout est appliqué ici, au clic sur « Enregistrer » : champs, logo, favicon et images de bannière (store-images.ts).

import { DEFAULT_WHATSAPP_TEMPLATE, unknownVariables, WHATSAPP_TEMPLATE_MAX } from "@/lib/whatsapp-template";
import { normalizeHomeOrder } from "@/lib/home-sections";
import { refresh } from "next/cache";
import { invalidateCatalogue } from "@/server/catalogue/cache";
import { z } from "zod";
import { isHexColor } from "@/lib/color";
import { activePixelIds, validatePixelList } from "@/lib/meta-pixel";
import { parseMapsUrl, parseSocialUrl, type SocialNetwork } from "@/lib/external-links";
import { ADDRESS_MAX, addressLines, validateAddress } from "@/lib/store-address";
import { normalizePhone } from "@/lib/phone";
import { OPENING_HOURS_MAX, openingHoursLines, validateOpeningHours } from "@/lib/opening-hours";
import { requireAdmin } from "@/server/auth/dal";
import { prisma } from "@/lib/prisma";
import type { StoreImageKind } from "@/lib/store-image-draft";
import { StaleStoreImagesError, updateStoreSettings, type StoreImageState, type StoreSettingsFormValues } from "./service";
import { discardStoreImages, prepareStoreImages, removeUnusedImages } from "./store-images";

/** Champs du formulaire + logo / image de bannière (erreur affichée sous l'image). */
type Field = keyof StoreSettingsFormValues | StoreImageKind;

export type SettingsFormState =
  | { ok: true; message: string; submissionId: number }
  | { ok: false; message: string; fieldErrors: Partial<Record<Field, string>>; submissionId: number }
  | undefined;

/** Texte facultatif : espaces retirés, longueur maximale ; vide → null. */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} : ${max} caractères maximum.`)
    .transform((v) => v || null);

const schema = z.object({
  storeName: z.string().trim().min(2, "Le nom doit contenir au moins 2 caractères.").max(60, "Le nom : 60 caractères maximum."),
  primaryColor: z.string().trim().refine(isHexColor, "Couleur invalide (format #RRGGBB)."),
  heroTitle: optionalText(80, "Titre"),
  heroSubtitle: optionalText(200, "Sous-titre"),
  heroCtaLabel: optionalText(30, "Texte du bouton"),
  phone: z.string().trim().max(40, "Numéro trop long."),
  email: z.union([z.literal(""), z.string().trim().max(120).pipe(z.email("Adresse email invalide."))]),
  address: optionalText(ADDRESS_MAX, "Adresse"),
  mapsUrl: z.string().max(1000, "Lien Google Maps trop long."),
  openingHours: optionalText(OPENING_HOURS_MAX, "Horaires"),
  facebook: z.string().max(400),
  instagram: z.string().max(400),
  tiktok: z.string().max(400),
  seoTitle: optionalText(70, "Titre Google"),
  seoDescription: optionalText(160, "Description Google"),
  whatsappMessageTemplate: optionalText(WHATSAPP_TEMPLATE_MAX, "Message WhatsApp"),
});

export async function saveStoreSettings(_previous: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  await requireAdmin();
  const submissionId = Date.now();
  const read = (key: string) => String(formData.get(key) ?? "").slice(0, 5000);

  const parsed = schema.safeParse(Object.fromEntries(Object.keys(schema.shape).map((key) => [key, read(key)])));
  const fieldErrors: Partial<Record<Field, string>> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) fieldErrors[issue.path[0] as Field] ??= issue.message;
  }

  // Validations spécifiques (téléphone, réseaux sociaux).
  const phoneInput = read("phone").trim();
  const phone = phoneInput ? normalizePhone(phoneInput) : null;
  if (phone && !phone.ok) fieldErrors.phone ??= phone.error;
  const addressError = validateAddress(read("address"));
  if (addressError) fieldErrors.address ??= addressError;
  const mapsInput = read("mapsUrl").trim();
  const maps = mapsInput ? parseMapsUrl(mapsInput) : null;
  if (maps && !maps.ok) fieldErrors.mapsUrl ??= maps.error;
  const hoursError = validateOpeningHours(read("openingHours"));
  if (hoursError) fieldErrors.openingHours ??= hoursError;

  // Message WhatsApp : variables inconnues refusées (elles disparaîtraient du message, l'admin doit le savoir).
  const unknown = unknownVariables(read("whatsappMessageTemplate"));
  if (unknown.length) {
    fieldErrors.whatsappMessageTemplate ??= `Variable${unknown.length > 1 ? "s" : ""} inconnue${unknown.length > 1 ? "s" : ""} : ${unknown.map((v) => `{${v}}`).join(", ")}. Utilisez les variables proposées.`;
  }

  // Pixels Meta : liste JSON (identifiant, libellé, actif), revalidée ici comme dans le navigateur.
  let rawPixels: unknown;
  try {
    rawPixels = JSON.parse(String(formData.get("metaPixels") ?? "[]").slice(0, 10_000) || "[]");
  } catch {
    rawPixels = null;
  }
  const pixels = validatePixelList(rawPixels);
  if (!pixels.ok) fieldErrors.metaPixels ??= pixels.error;
  const pixelEnabled = formData.get("metaPixelEnabled") === "on";
  if (pixels.ok && pixelEnabled && activePixelIds(true, pixels.value).length === 0) {
    fieldErrors.metaPixels ??= "Ajoutez au moins un Pixel actif, ou désactivez le Pixel Meta.";
  }

  const socialLinks: Partial<Record<SocialNetwork, string>> = {};
  for (const network of ["facebook", "instagram", "tiktok"] as const) {
    const input = read(network).trim();
    if (!input) continue;
    const result = parseSocialUrl(network, input);
    if (result.ok) socialLinks[network] = result.value;
    else fieldErrors[network] ??= result.error;
  }

  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return { ok: false, message: "Certains champs sont à corriger.", fieldErrors, submissionId };
  }

  // Images : traitées seulement une fois les champs valides ; une image refusée → rien n'est enregistré.
  const current = await prisma.storeSettings.findUnique({ where: { id: 1 }, select: { logoKey: true, faviconKey: true, heroImageKeys: true } });
  const images = await prepareStoreImages(formData, {
    logoKey: current?.logoKey ?? null,
    faviconKey: current?.faviconKey ?? null,
    heroImageKeys: current?.heroImageKeys ?? [],
  });
  if (!images.ok) return { ok: false, message: images.error, fieldErrors: { [images.kind]: images.error }, submissionId };

  const d = parsed.data;
  let previous: StoreImageState;
  try {
    // Transaction : tout ou rien (voir service.ts). Les anciens fichiers ne sont supprimés qu'APRÈS sa validation.
    previous = await updateStoreSettings({
      storeName: d.storeName,
      primaryColor: d.primaryColor.toLowerCase(),
      heroTitle: d.heroTitle,
      heroSubtitle: d.heroSubtitle,
      heroCtaLabel: d.heroCtaLabel,
      phone: phone?.ok ? phone.value : null,
      email: d.email || null,
      // Lignes vides et espaces superflus retirés ; vide → null (bloc masqué).
      address: d.address ? addressLines(d.address).join("\n") || null : null,
      mapsUrl: maps?.ok ? maps.value : null,
      openingHours: d.openingHours ? openingHoursLines(d.openingHours).join("\n") || null : null,
      socialLinks,
      seoTitle: d.seoTitle,
      seoDescription: d.seoDescription,
      // Identique au message par défaut → null (le défaut suivra d'éventuelles évolutions du site).
      whatsappMessageTemplate: d.whatsappMessageTemplate && d.whatsappMessageTemplate.replace(/\r\n?/g, "\n") !== DEFAULT_WHATSAPP_TEMPLATE ? d.whatsappMessageTemplate.replace(/\r\n?/g, "\n") : null,
      showFeatured: formData.get("showFeatured") === "on",
      showNewArrivals: formData.get("showNewArrivals") === "on",
      showCategories: formData.get("showCategories") === "on",
      // « categories,featured,newArrivals » : nettoyé et complété (jamais de section perdue).
      homeSectionsOrder: normalizeHomeOrder(String(formData.get("homeSectionsOrder") ?? "").slice(0, 200)),
      metaPixelEnabled: pixelEnabled,
      metaPixels: pixels.ok ? pixels.value : [],
    }, images.changes, images.keptHeroKeys);
  } catch (error) {
    // Transaction annulée : base inchangée ; seuls les fichiers créés pour cet enregistrement sont supprimés.
    await discardStoreImages(images.created);
    if (error instanceof StaleStoreImagesError) {
      const message = "La bannière a été modifiée entre-temps (autre onglet ?) : rechargez la page.";
      return { ok: false, message, fieldErrors: { hero: message }, submissionId };
    }
    console.error("[paramètres] enregistrement impossible :", error);
    return { ok: false, message: "Enregistrement impossible pour le moment. Réessayez.", fieldErrors: {}, submissionId };
  }
  await removeUnusedImages(previous, images.changes);
  refresh();
  invalidateCatalogue();
  return { ok: true, message: "Paramètres enregistrés.", submissionId };
}
