// Formulaire de commande directe (bouton « Acheter ») : champs, limites et validation.
// Logique pure (navigateur + serveur), testée par order-form.test.ts. Le serveur revalide TOUJOURS.
import { normalizePhone } from "./phone";

export const ORDER_FIELDS = ["customerName", "city", "address", "phone"] as const;
export type OrderField = (typeof ORDER_FIELDS)[number];
export type OrderFormValues = Record<OrderField, string>;

export const ORDER_LIMITS: Record<OrderField, { min: number; max: number }> = {
  customerName: { min: 2, max: 80 },
  city: { min: 2, max: 60 },
  address: { min: 5, max: 300 },
  phone: { min: 6, max: 30 },
};

export const ORDER_LABELS: Record<OrderField, string> = {
  customerName: "Nom",
  city: "Ville",
  address: "Adresse de livraison",
  phone: "Numéro de téléphone",
};

/** Nom du champ piège (invisible pour un humain) : rempli = robot, demande ignorée sans message. */
export const ORDER_HONEYPOT = "website";

export type OrderValidation =
  | { ok: true; data: OrderFormValues }
  | { ok: false; fieldErrors: Partial<Record<OrderField, string>> };

const clean = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();

export function validateOrder(raw: Partial<Record<OrderField, unknown>>): OrderValidation {
  const values: OrderFormValues = {
    customerName: clean(raw.customerName),
    city: clean(raw.city),
    // Adresse : retours à la ligne conservés (étage, quartier…), espaces en trop retirés.
    // \r\n → \n : l'envoi d'un formulaire convertit les retours à la ligne en CRLF.
    address: String(raw.address ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim(),
    phone: clean(raw.phone),
  };
  const fieldErrors: Partial<Record<OrderField, string>> = {};
  for (const field of ORDER_FIELDS) {
    const { min, max } = ORDER_LIMITS[field];
    const length = values[field].length;
    if (length === 0) fieldErrors[field] = `${ORDER_LABELS[field]} : champ obligatoire.`;
    else if (length < min) fieldErrors[field] = `${ORDER_LABELS[field]} : ${min} caractères minimum.`;
    else if (length > max) fieldErrors[field] = `${ORDER_LABELS[field]} : ${max} caractères maximum.`;
  }
  if (!fieldErrors.phone) {
    const phone = normalizePhone(values.phone);
    if (phone.ok) values.phone = phone.value;
    else fieldErrors.phone = phone.error;
  }
  return Object.keys(fieldErrors).length > 0 ? { ok: false, fieldErrors } : { ok: true, data: values };
}

// ── Admin : modification d'une commande (coordonnées + suivi) ────────────────────────────────────

export const ORDER_STATUSES = ["NEW", "CONFIRMED", "DELIVERED", "CANCELLED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  NEW: "Nouvelle",
  CONFIRMED: "Confirmée",
  DELIVERED: "Livrée",
  CANCELLED: "Annulée",
};
export const ORDER_NOTE_MAX = 500;

export type OrderUpdateValues = OrderFormValues & { status: string; adminNote: string };
export type OrderUpdateField = OrderField | "status" | "adminNote";
export type OrderUpdateData = OrderFormValues & { status: OrderStatus; adminNote: string | null };
export type OrderUpdateValidation =
  | { ok: true; data: OrderUpdateData }
  | { ok: false; fieldErrors: Partial<Record<OrderUpdateField, string>> };

/** Mêmes règles que le formulaire public (obligatoires, longueurs, téléphone normalisé) + statut et note. */
export function validateOrderUpdate(raw: Partial<Record<OrderUpdateField, unknown>>): OrderUpdateValidation {
  const base = validateOrder(raw);
  const fieldErrors: Partial<Record<OrderUpdateField, string>> = base.ok ? {} : { ...base.fieldErrors };
  const status = String(raw.status ?? "");
  if (!(ORDER_STATUSES as readonly string[]).includes(status)) fieldErrors.status = "Statut invalide.";
  const note = String(raw.adminNote ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").trim();
  if (note.length > ORDER_NOTE_MAX) fieldErrors.adminNote = `Note : ${ORDER_NOTE_MAX} caractères maximum.`;
  if (!base.ok || Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, data: { ...base.data, status: status as OrderStatus, adminNote: note || null } };
}
