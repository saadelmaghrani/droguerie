"use server";
// Formulaire PUBLIC « Acheter » (sans connexion) : tout est revalidé ici, rien n'est fait confiance au navigateur.
//  - produit : revérifié (visible ET commande directe activée) ;
//  - champs : validateOrder (obligatoires, longueurs, téléphone normalisé) ;
//  - robots : champ piège + 5 demandes max par IP / 10 min.
// Succès → page de remerciement (aucune donnée personnelle dans l'adresse : seulement le numéro de demande).

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isDemoClientStage } from "@/lib/demo-stage";
import { isValidSlug } from "@/lib/slug";
import { ORDER_FIELDS, ORDER_HONEYPOT, validateOrder, type OrderField, type OrderFormValues } from "@/lib/order-form";
import { createOrder, tooManyOrders } from "./service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OrderFormState =
  | { ok: false; message: string; fieldErrors: Partial<Record<OrderField, string>>; values: OrderFormValues; submissionId: number }
  | undefined;

/** `variantId` : taille choisie sur la fiche (?taille=…), revérifiée par le serveur ; null = produit sans variante. */
export async function placeOrder(slug: string, variantId: string | null, _previous: OrderFormState, formData: FormData): Promise<OrderFormState> {
  const submissionId = Date.now();
  const values = Object.fromEntries(ORDER_FIELDS.map((f) => [f, String(formData.get(f) ?? "").slice(0, 600)])) as OrderFormValues;
  const fail = (message: string, fieldErrors: Partial<Record<OrderField, string>> = {}) =>
    ({ ok: false, message, fieldErrors, values, submissionId }) as const;

  if (typeof slug !== "string" || !isValidSlug(slug)) return fail("Produit introuvable.");
  if (variantId !== null && (typeof variantId !== "string" || !UUID.test(variantId))) return fail("Taille introuvable.");
  if (isDemoClientStage()) return fail("La commande en ligne n'est pas disponible. Contactez-nous sur WhatsApp.");
  // Champ piège rempli : robot. On fait comme si de rien n'était (aucune information utile pour lui).
  if (String(formData.get(ORDER_HONEYPOT) ?? "").trim()) redirect("/commande/merci");

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  if (tooManyOrders(ip)) return fail("Trop de demandes envoyées. Patientez quelques minutes ou contactez-nous sur WhatsApp.");

  const checked = validateOrder(values);
  if (!checked.ok) return fail("Certains champs sont à corriger.", checked.fieldErrors);

  const order = await createOrder(slug, checked.data, variantId);
  if (!order.ok) {
    return fail(
      order.reason === "variant"
        ? "Cette taille n'est plus disponible ou les tailles ont changé : rechargez la page et choisissez une taille."
        : "Ce produit ne peut plus être commandé en ligne. Contactez-nous sur WhatsApp.",
    );
  }
  console.info(`[commande] Demande n° ${order.number} reçue (${slug}).`);
  redirect(`/commande/merci?n=${order.number}`);
}
