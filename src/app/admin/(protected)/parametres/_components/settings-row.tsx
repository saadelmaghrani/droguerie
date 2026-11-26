"use client";

// Une carte de la page « Paramètres » : titre (+ badge d'état), description, résumé de la configuration
// enregistrée, puis un bouton d'action (icône + libellé propre à la section) qui ouvre un panneau latéral
// avec UNIQUEMENT les réglages de cette section. Fermé par défaut.
// Le contenu du panneau (children) gère lui-même son corps et son pied (voir SettingsSheetBody / Footer).
// Lien direct possible : /admin/parametres#<id> ouvre le panneau (ex. #ia depuis « Nouveau produit »).
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export function SettingsRow({
  id,
  title,
  description,
  summary,
  badge,
  icon,
  actionLabel,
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
  /** Ouverture contrôlée par le parent (formulaire) ; sinon gérée ici. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = (value: boolean) => (onOpenChange ? onOpenChange(value) : setLocalOpen(value));

  // Arrivée par un lien …#id : panneau ouvert directement.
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
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full gap-0 data-[side=right]:sm:max-w-lg">
          <SheetHeader className="border-b pr-12">
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          {children}
        </SheetContent>
      </Sheet>
    </li>
  );
}

/** Corps défilant du panneau. */
export function SettingsSheetBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("grid flex-1 content-start gap-5 overflow-y-auto p-4", className)}>{children}</div>;
}

/** Pied du panneau (boutons), toujours visible. */
export function SettingsSheetFooter({ children }: { children: React.ReactNode }) {
  return <SheetFooter className="flex-row justify-end border-t">{children}</SheetFooter>;
}
