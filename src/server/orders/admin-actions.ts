"use server";
// Page admin « Commandes » : modification (coordonnées, statut, note) et suppression d'une commande.
// RÈGLE DU PROJET : requireAdmin() AVANT toute lecture ou écriture ; tout est revalidé ici.

import { refresh } from "next/cache";
import { z } from "zod";
import { ORDER_FIELDS, validateOrderUpdate, type OrderUpdateField, type OrderUpdateValues } from "@/lib/order-form";
import { isDemoClientStage } from "@/lib/demo-stage";
import { requireAdmin } from "@/server/auth/dal";
import { deleteOrder, updateOrder } from "./service";

const uuid = z.uuid();

export type OrderEditState =
  | { ok: true; message: string; submissionId: number }
  | { ok: false; message: string; fieldErrors: Partial<Record<OrderUpdateField, string>>; values: OrderUpdateValues; submissionId: number }
  | undefined;

export async function saveOrder(id: string, _previous: OrderEditState, formData: FormData): Promise<OrderEditState> {
  await requireAdmin();
  const submissionId = Date.now();
  const values = {
    ...Object.fromEntries(ORDER_FIELDS.map((f) => [f, String(formData.get(f) ?? "").slice(0, 600)])),
    status: String(formData.get("status") ?? ""),
    adminNote: String(formData.get("adminNote") ?? "").slice(0, 2000),
  } as OrderUpdateValues;
  const fail = (message: string, fieldErrors: Partial<Record<OrderUpdateField, string>> = {}) =>
    ({ ok: false, message, fieldErrors, values, submissionId }) as const;

  if (isDemoClientStage() || !uuid.safeParse(id).success) return fail("Commande introuvable.");
  const checked = validateOrderUpdate(values);
  if (!checked.ok) return fail("Certains champs sont à corriger.", checked.fieldErrors);
  if (!(await updateOrder(id, checked.data))) return fail("Cette commande n'existe plus.");
  refresh();
  return { ok: true, message: "Commande mise à jour.", submissionId };
}

export async function removeOrder(id: string): Promise<{ ok: boolean; message: string }> {
  await requireAdmin();
  if (isDemoClientStage() || !uuid.safeParse(id).success) return { ok: false, message: "Commande introuvable." };
  if (!(await deleteOrder(id))) return { ok: false, message: "Cette commande a déjà été supprimée." };
  refresh();
  return { ok: true, message: "Commande supprimée." };
}
