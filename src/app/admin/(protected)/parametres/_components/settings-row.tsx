"use client";

// Une carte de la page « Paramètres » : titre (+ badge d'état), description, résumé de la configuration
// enregistrée, puis un bouton d'action (icône + libellé propre à la section) qui ouvre une fenêtre modale
// CENTRÉE et compacte (512 px max, hauteur selon le contenu, 85 % de l'écran au plus avec défilement
// interne) avec UNIQUEMENT les réglages de cette section. Fermée par défaut.
// Le contenu de la fenêtre (children) gère lui-même son corps et son pied (SettingsDialogBody / Footer).
// Lien direct possible : /admin/parametres#<id> ouvre la fenêtre (ex. #ia depuis « Nouveau produit »).
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function SettingsRow({
  id,
  title,
  description,
  summary,
  badge,
  icon,
  actionLabel,
  wide = false,
  open: controlledOpen,
  onOpenChange,
  children,
}: {
  id: string;
  title: string;
  description: string;
  summary: React.ReactNode;
  badge?: React.ReactNode;
  /** Icône (élément déjà rendu, ex. <Store /> : transmissible depuis un composant serveur) et libellé du bouton. */
  icon: React.ReactNode;
  actionLabel: string;
  /** Fenêtre plus large (672 px au lieu de 512) pour les éditeurs à plusieurs colonnes. */
  wide?: boolean;
  /** Ouverture contrôlée par le parent (formulaire) ; sinon gérée ici. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = (value: boolean) => (onOpenChange ? onOpenChange(value) : setLocalOpen(value));

  // Arrivée par un lien …#id : fenêtre ouverte directement.
  useEffect(() => {
    if (window.location.hash !== `#${id}`) return;
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- au chargement seulement
  }, []);

  return (
    <li id={id} className="flex scroll-mt-20 flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-heading text-base font-medium">{title}</h2>
          {badge}
        </div>
        <p className="text-sm text-muted-foreground">{description}</p>
        <div className="mt-1 truncate text-sm text-foreground/80">{summary}</div>
      </div>
      {/* mt-auto : bouton toujours en bas de la carte, aligné d'une carte à l'autre. */}
      <div className="mt-auto">
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          {icon}
          {actionLabel}
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* Centrée (composant Dialog), compacte, hauteur selon le contenu ; seul le corps défile si besoin. */}
        <DialogContent className={cn("flex max-h-[90vh] w-full flex-col gap-0 overflow-hidden p-0 shadow-xl", wide ? "sm:max-w-2xl" : "sm:max-w-lg")}>
          <DialogHeader className="gap-1 border-b p-4 pr-12">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    </li>
  );
}

/** Corps de la fenêtre : défile seulement si le contenu dépasse la hauteur disponible. */
export function SettingsDialogBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("grid min-h-0 flex-1 content-start gap-5 overflow-x-hidden overflow-y-auto p-4", className)}>{children}</div>;
}

/** Pied de la fenêtre (Annuler / Enregistrer alignés à droite), toujours visible. */
export function SettingsDialogFooter({ children }: { children: React.ReactNode }) {
  return <div className="flex shrink-0 flex-row justify-end gap-2 rounded-b-xl border-t bg-muted/50 p-4">{children}</div>;
}
