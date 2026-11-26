"use client";

// Formulaire « Acheter » : Nom, Ville, Adresse, Téléphone (tous obligatoires). Validation dans le navigateur
// pour un retour immédiat, puis revalidation complète côté serveur (src/server/orders/actions.ts).
import { useActionState, useState } from "react";
import { CircleAlert, Loader2, Send } from "lucide-react";
import { ORDER_FIELDS, ORDER_HONEYPOT, ORDER_LABELS, ORDER_LIMITS, validateOrder, type OrderField, type OrderFormValues } from "@/lib/order-form";
import type { OrderFormState } from "@/server/orders/actions";

const EMPTY: OrderFormValues = { customerName: "", city: "", address: "", phone: "" };
const INPUT =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[var(--brand)] focus:ring-3 focus:ring-[var(--brand)]/20 aria-invalid:border-red-500 disabled:opacity-60";

const FIELD_INPUT: Record<OrderField, { type: string; autoComplete: string; placeholder: string; inputMode?: "tel" }> = {
  customerName: { type: "text", autoComplete: "name", placeholder: "Ex. Karim Alaoui" },
  city: { type: "text", autoComplete: "address-level2", placeholder: "Ex. Casablanca" },
  address: { type: "text", autoComplete: "street-address", placeholder: "Rue, numéro, quartier, étage…" },
  phone: { type: "tel", autoComplete: "tel", placeholder: "06 12 34 56 78", inputMode: "tel" },
};

export function OrderForm({ action }: { action: (state: OrderFormState, formData: FormData) => Promise<OrderFormState> }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [values, setValues] = useState<OrderFormValues>(state?.values ?? EMPTY);
  const [clientErrors, setClientErrors] = useState<Partial<Record<OrderField, string>>>({});
  // Erreur affichée : celle du navigateur, sinon celle du serveur tant que le champ n'a pas été modifié.
  const errorOf = (f: OrderField) => clientErrors[f] ?? (state && state.values[f] === values[f] ? state.fieldErrors[f] : undefined);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        const checked = validateOrder(values);
        if (!checked.ok) {
          event.preventDefault();
          setClientErrors(checked.fieldErrors);
          document.getElementById(`order-${Object.keys(checked.fieldErrors)[0]}`)?.focus();
        }
      }}
      className="grid gap-5"
      noValidate
    >
      {ORDER_FIELDS.map((field) => {
        const error = errorOf(field);
        const id = `order-${field}`;
        const props = {
          id,
          name: field,
          value: values[field],
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            setValues((v) => ({ ...v, [field]: e.target.value }));
            setClientErrors((c) => ({ ...c, [field]: undefined }));
          },
          required: true,
          maxLength: ORDER_LIMITS[field].max,
          disabled: pending,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": error ? `${id}-error` : undefined,
          className: INPUT,
          ...FIELD_INPUT[field],
        };
        return (
          <div key={field} className="grid gap-1.5">
            <label htmlFor={id} className="text-sm font-medium text-slate-800">
              {ORDER_LABELS[field]} <span className="text-red-600" aria-hidden>*</span>
            </label>
            {field === "address" ? <textarea {...props} rows={3} /> : <input {...props} />}
            {error && (
              <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm text-red-700">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {error}
              </p>
            )}
          </div>
        );
      })}

      {/* Champ piège : invisible pour une personne, souvent rempli par les robots. */}
      <div className="hidden" aria-hidden>
        <label htmlFor={ORDER_HONEYPOT}>Ne pas remplir</label>
        <input id={ORDER_HONEYPOT} name={ORDER_HONEYPOT} type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {state && Object.keys(state.fieldErrors).length === 0 && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-5 py-2 font-semibold text-[var(--brand-foreground)] shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Send className="size-5" aria-hidden />}
        {pending ? "Envoi en cours…" : "Envoyer ma demande"}
      </button>
      <p className="text-xs text-slate-500">
        Vos informations servent uniquement à vous contacter pour confirmer et livrer votre commande. Aucun paiement en ligne :
        nous vous appelons pour confirmer le prix et la livraison.
      </p>
    </form>
  );
}
