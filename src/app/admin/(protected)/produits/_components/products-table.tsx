"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Ellipsis, ExternalLink, Eye, EyeOff, FilePen, ImageOff, Loader2, Pencil, Send, ShoppingBag, Star, Trash2 } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { mediaUrl } from "@/lib/media";
import { formatPrice } from "@/lib/price";
import { changeProductStatus, removeProduct, toggleProductDirectOrder, toggleProductFeatured } from "@/server/products/actions";
import type { ProductListRow } from "@/server/products/service";
import { StatusBadge } from "./status-badge";

/**
 * Raison pour laquelle le produit n'est PAS visible sur le site (sinon null). Même règle que le site public :
 * visible ⇔ statut « Publié » ET catégorie visible (src/server/catalogue/queries.ts).
 */
function hiddenReason(row: ProductListRow): string | null {
  if (row.status === "DRAFT") return "Brouillon : pas encore publié sur le site";
  if (row.status === "HIDDEN") return "Produit masqué : invisible sur le site";
  if (!row.category.isActive) return "Catégorie masquée : produit invisible sur le site";
  return null;
}

/** Ouvre la fiche publique dans un nouvel onglet ; désactivé (avec la raison) si le produit n'est pas visible. */
function ViewOnSiteButton({ row }: { row: ProductListRow }) {
  const reason = hiddenReason(row);
  if (reason) {
    // Bouton désactivé dans un <span> : l'info-bulle reste visible au survol et au clavier.
    return (
      <span title={reason} tabIndex={0} aria-label={`Voir « ${row.name} » sur le site — indisponible : ${reason}`} className="inline-flex rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        <Button variant="ghost" size="icon" disabled aria-hidden tabIndex={-1} className="pointer-events-none">
          <ExternalLink className="size-4" aria-hidden />
        </Button>
      </span>
    );
  }
  return (
    <Button variant="ghost" size="icon" asChild>
      <a
        href={`/produits/${row.slug}`}
        target="_blank"
        rel="noopener noreferrer"
        title="Voir sur le site (nouvel onglet)"
        aria-label={`Voir « ${row.name} » sur le site (nouvel onglet)`}
      >
        <ExternalLink className="size-4" aria-hidden />
      </a>
    </Button>
  );
}

type ActionResult = { ok: boolean; message: string };

/** `demo` : mode présentation client (commande directe masquée). */
export function ProductsTable({ rows, demo = false }: { rows: ProductListRow[]; demo?: boolean }) {
  const [toDelete, setToDelete] = useState<ProductListRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(id: string, action: () => Promise<ActionResult>, after?: () => void) {
    setBusyId(id);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) toast.success(result.message);
        else toast.error(result.message);
        after?.();
      } catch {
        toast.error("Une erreur inattendue est survenue. Réessayez.");
      } finally {
        setBusyId(null);
      }
    });
  }

  return (
    <>
      {/* Tableau clair : en-tête sur fond distinct, lignes aérées séparées par des bordures fines,
          colonnes alignées (texte à gauche, montants et dates à droite, compteur centré, actions à droite). */}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
        <table className="w-full border-collapse text-sm" aria-label="Produits">
          <thead className="border-b bg-muted/60 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            <tr>
              <th scope="col" className="h-11 px-4 text-left align-middle md:w-[40%]">Produit</th>
              <th scope="col" className="hidden h-11 px-4 text-left align-middle md:table-cell">Catégorie</th>
              <th scope="col" className="hidden h-11 px-4 text-left align-middle sm:table-cell">Statut</th>
              <th scope="col" className="hidden h-11 px-4 text-right align-middle lg:table-cell">Prix</th>
              <th scope="col" className="hidden h-11 px-4 text-center align-middle lg:table-cell">Photos</th>
              <th scope="col" className="hidden h-11 px-4 text-right align-middle lg:table-cell">Modifié le</th>
              <th scope="col" className="h-11 w-px px-3 text-right align-middle"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {rows.map((row) => {
              const busy = busyId === row.id && isPending;
              return (
                <tr key={row.id} className="align-middle transition-colors hover:bg-muted/40">
                  <td className="max-w-0 px-4 py-4">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => run(row.id, () => toggleProductFeatured(row.id, !row.isFeatured))}
                        disabled={busy}
                        aria-pressed={row.isFeatured}
                        aria-label={row.isFeatured ? `Retirer « ${row.name} » des produits plus vendus` : `Ajouter « ${row.name} » aux produits plus vendus`}
                        title={row.isFeatured ? "Plus vendus (cliquer pour retirer)" : "Ajouter aux plus vendus"}
                        className="shrink-0 rounded text-muted-foreground transition-colors hover:text-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      >
                        <Star className={`size-4 ${row.isFeatured ? "fill-amber-400 text-amber-500" : ""}`} aria-hidden />
                      </button>
                      {/* Vignette de la photo principale (320 px, affichée en 40 px) */}
                      <div className="relative size-11 shrink-0 overflow-hidden rounded-lg border bg-muted/40">
                        {row.primaryImageKey ? (
                          <Image src={mediaUrl(row.primaryImageKey, 320)} alt="" fill sizes="44px" unoptimized className="object-cover" />
                        ) : (
                          <ImageOff className="absolute inset-0 m-auto size-4 text-muted-foreground" aria-hidden />
                        )}
                      </div>
                      <div className="min-w-0">
                        <Link href={`/admin/produits/${row.id}`} className="block truncate font-medium hover:underline">
                          {row.name}
                        </Link>
                        {(row.reference || row.brand) && (
                          <p className="truncate text-xs text-muted-foreground">
                            {[row.reference && `Réf. ${row.reference}`, row.brand].filter(Boolean).join(" · ")}
                          </p>
                        )}
                        {/* Sur petit écran : catégorie et statut sous le nom */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 md:hidden">
                          <span className="sm:hidden"><StatusBadge status={row.status} /></span>
                          <span className="text-xs text-muted-foreground">{row.category.name}</span>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-4 py-4 md:table-cell">
                    {row.category.name}
                    {!row.category.isActive && <span className="block text-xs text-amber-700">Catégorie masquée</span>}
                  </td>
                  <td className="hidden px-4 py-4 sm:table-cell">
                    <StatusBadge status={row.status} />
                    {!demo && row.directOrderEnabled && (
                      <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground" title="Commande directe activée : bouton « Acheter » sur la fiche">
                        <ShoppingBag className="size-3" aria-hidden />
                        Acheter
                      </span>
                    )}
                  </td>
                  <td className="hidden whitespace-nowrap px-4 py-4 text-right lg:table-cell">
                    {row.price === null ? (
                      <span className="text-xs text-muted-foreground">Sur demande</span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1.5 tabular-nums"
                        title={row.showPrice ? "Prix affiché sur le site" : "Prix masqué sur le site (« Prix sur demande »)"}
                      >
                        {formatPrice(row.price)}
                        {row.showPrice ? (
                          <Eye className="size-3.5 text-emerald-600" aria-label="affiché sur le site" />
                        ) : (
                          <EyeOff className="size-3.5 text-muted-foreground" aria-label="masqué sur le site" />
                        )}
                      </span>
                    )}
                  </td>
                  <td className="hidden px-4 py-4 text-center lg:table-cell">
                    {row.imageCount > 0 ? (
                      <span className="tabular-nums">{row.imageCount}/3</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <ImageOff className="size-3.5" aria-hidden />
                        Aucune
                      </span>
                    )}
                  </td>
                  <td className="hidden whitespace-nowrap px-4 py-4 text-right text-muted-foreground tabular-nums lg:table-cell">
                    {row.updatedAtLabel}
                  </td>
                  <td className="px-3 py-4">
                    <div className="flex items-center justify-end gap-0.5">
                      {busy && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="En cours…" />}
                      <ViewOnSiteButton row={row} />
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" disabled={busy} aria-label={`Actions pour ${row.name}`}>
                            <Ellipsis className="size-4" aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          <DropdownMenuItem asChild>
                            <Link href={`/admin/produits/${row.id}`}>
                              <Pencil aria-hidden />
                              Modifier
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link href={`/admin/produits/${row.id}/apercu`}>
                              <Eye aria-hidden />
                              Aperçu
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {row.status !== "PUBLISHED" && (
                            <DropdownMenuItem onSelect={() => run(row.id, () => changeProductStatus(row.id, "PUBLISHED"))}>
                              <Send aria-hidden />
                              Publier
                            </DropdownMenuItem>
                          )}
                          {row.status !== "DRAFT" && (
                            <DropdownMenuItem onSelect={() => run(row.id, () => changeProductStatus(row.id, "DRAFT"))}>
                              <FilePen aria-hidden />
                              Repasser en brouillon
                            </DropdownMenuItem>
                          )}
                          {row.status !== "HIDDEN" && (
                            <DropdownMenuItem onSelect={() => run(row.id, () => changeProductStatus(row.id, "HIDDEN"))}>
                              <EyeOff aria-hidden />
                              Masquer du site
                            </DropdownMenuItem>
                          )}
                          {!demo && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onSelect={() => run(row.id, () => toggleProductDirectOrder(row.id, !row.directOrderEnabled))}>
                                <ShoppingBag aria-hidden />
                                {row.directOrderEnabled ? "Désactiver la commande directe" : "Activer la commande directe"}
                              </DropdownMenuItem>
                            </>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(row)}>
                            <Trash2 aria-hidden />
                            Supprimer
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && !isPending && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer « {toDelete?.name} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le produit et ses photos seront supprimés définitivement. Pour le retirer du site sans le perdre,
              utilisez plutôt « Masquer du site ».
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Annuler</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={() => toDelete && run(toDelete.id, () => removeProduct(toDelete.id), () => setToDelete(null))}
            >
              {isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Supprimer
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
