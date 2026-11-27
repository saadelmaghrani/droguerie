"use client";

// Actions d'une commande (page « Commandes ») : « Modifier » (fenêtre : coordonnées, statut, note) et
// « Supprimer » (confirmation). Validation dans le navigateur (mêmes règles que le serveur, qui revalide).
import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from "react";
import { CircleAlert, Loader2, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatPhone } from "@/lib/phone";
import {
  ORDER_LABELS,
  ORDER_LIMITS,
  ORDER_NOTE_MAX,
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  validateOrderUpdate,
  type OrderStatus,
  type OrderUpdateField,
  type OrderUpdateValues,
} from "@/lib/order-form";
import { removeOrder, saveOrder } from "@/server/orders/admin-actions";

export type EditableOrder = {
  id: string;
  number: number;
  customerName: string;
  city: string;
  address: string;
  phone: string;
  status: OrderStatus;
  adminNote: string | null;
};

function OrderEditDialog({ order, open, onOpenChange }: { order: EditableOrder; open: boolean; onOpenChange: (open: boolean) => void }) {
  const initial: OrderUpdateValues = {
    customerName: order.customerName,
    city: order.city,
    address: order.address,
    phone: formatPhone(order.phone),
    status: order.status,
    adminNote: order.adminNote ?? "",
  };
  const [values, setValues] = useState(initial);
  const [clientErrors, setClientErrors] = useState<Partial<Record<OrderUpdateField, string>>>({});
  const [state, formAction, pending] = useActionState(saveOrder.bind(null, order.id), undefined);
  const set = (field: OrderUpdateField, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setClientErrors((e) => ({ ...e, [field]: undefined }));
  };

  // Résultat du serveur traité une seule fois (succès → fermeture ; échec → message).
  const handled = useRef<number | null>(null);
  useEffect(() => {
    if (!state || handled.current === state.submissionId) return;
    handled.current = state.submissionId;
    if (state.ok) {
      toast.success(state.message);
      onOpenChange(false);
    } else toast.error(state.message);
  }, [state, onOpenChange]);

  // Erreur serveur affichée tant que le champ n'a pas été modifié depuis l'envoi.
  const serverError = (field: OrderUpdateField) =>
    state && !state.ok && state.values[field] === values[field] ? state.fieldErrors[field] : undefined;
  const errorOf = (field: OrderUpdateField) => clientErrors[field] ?? serverError(field);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const checked = validateOrderUpdate(values);
    if (!checked.ok) {
      setClientErrors(checked.fieldErrors);
      toast.error("Certains champs sont à corriger.");
      return;
    }
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    startTransition(() => formAction(data));
  };

  const field = (name: "customerName" | "city" | "phone", type = "text") => (
    <div className="grid gap-1.5">
      <Label htmlFor={`o-${name}`}>{ORDER_LABELS[name]}</Label>
      <Input
        id={`o-${name}`}
        type={type}
        value={values[name]}
        onChange={(e) => set(name, e.target.value)}
        maxLength={ORDER_LIMITS[name].max}
        disabled={pending}
        aria-invalid={errorOf(name) ? true : undefined}
        aria-describedby={errorOf(name) ? `o-${name}-error` : undefined}
        autoComplete="off"
      />
      {errorOf(name) && <FieldError id={`o-${name}-error`}>{errorOf(name)}</FieldError>}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Modifier la commande n° {order.number}</DialogTitle>
          <DialogDescription>Coordonnées du client, suivi et note interne (jamais montrée au client).</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4" aria-label={`Modifier la commande n° ${order.number}`}>
          {field("customerName")}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("city")}
            {field("phone", "tel")}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="o-address">{ORDER_LABELS.address}</Label>
            <Textarea
              id="o-address"
              value={values.address}
              onChange={(e) => set("address", e.target.value)}
              maxLength={ORDER_LIMITS.address.max}
              rows={3}
              disabled={pending}
              aria-invalid={errorOf("address") ? true : undefined}
              aria-describedby={errorOf("address") ? "o-address-error" : undefined}
            />
            {errorOf("address") && <FieldError id="o-address-error">{errorOf("address")}</FieldError>}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="o-status">Statut</Label>
            <Select value={values.status} onValueChange={(v) => set("status", v)} disabled={pending}>
              <SelectTrigger id="o-status" className="w-full" aria-invalid={errorOf("status") ? true : undefined}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORDER_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {ORDER_STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errorOf("status") && <FieldError>{errorOf("status")}</FieldError>}
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-baseline justify-between">
              <Label htmlFor="o-adminNote">
                Note interne <span className="font-normal text-muted-foreground">(facultatif)</span>
              </Label>
              <span className="text-xs tabular-nums text-muted-foreground">
                {values.adminNote.length}/{ORDER_NOTE_MAX}
              </span>
            </div>
            <Textarea
              id="o-adminNote"
              value={values.adminNote}
              onChange={(e) => set("adminNote", e.target.value)}
              maxLength={ORDER_NOTE_MAX}
              rows={2}
              placeholder="Ex. livraison prévue jeudi, client à rappeler…"
              disabled={pending}
              aria-invalid={errorOf("adminNote") ? true : undefined}
            />
            {errorOf("adminNote") && <FieldError>{errorOf("adminNote")}</FieldError>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FieldError({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm text-destructive">
      <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

export function OrderActions({ order }: { order: EditableOrder }) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, startDelete] = useTransition();

  const remove = () =>
    startDelete(async () => {
      try {
        const result = await removeOrder(order.id);
        if (result.ok) {
          toast.success(result.message);
          setConfirmDelete(false);
        } else toast.error(result.message);
      } catch {
        toast.error("Une erreur inattendue est survenue. Réessayez.");
      }
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions de la commande n° ${order.number}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil aria-hidden />
            Modifier
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden />
            Supprimer
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Fenêtre recréée à chaque ouverture : valeurs repartant de la commande enregistrée. */}
      {editing && <OrderEditDialog order={order} open={editing} onOpenChange={setEditing} />}

      <AlertDialog open={confirmDelete} onOpenChange={(open) => !deleting && setConfirmDelete(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer la commande n° {order.number} ?</AlertDialogTitle>
            <AlertDialogDescription>
              La demande de {order.customerName} ({order.city}) sera supprimée définitivement. Cette action est irréversible.
              Pour la garder dans l&apos;historique, passez-la plutôt au statut « Annulée ».
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Annuler</AlertDialogCancel>
            <Button variant="destructive" disabled={deleting} onClick={remove}>
              {deleting && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Supprimer définitivement
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
