"use client";

// Une ligne de la liste « Paramètres » : titre, résumé compact de la configuration actuelle et bouton
// « Modifier », qui ouvre un panneau latéral avec UNIQUEMENT les réglages de ce modèle.
// Le contenu du panneau (children) gère lui-même son corps et son pied (voir SettingsSheetBody / Footer).
// Lien direct possible : /admin/parametres#<id> ouvre le panneau (ex. #ia depuis « Nouveau produit »).
import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export function SettingsRow({
  id,
  title,
  description,
  summary,
  badge,
  open: controlledOpen,
  onOpenChange,
  children,
}: {
  id: string;
  title: string;
  description: string;
  summary: React.ReactNode;
  badge?: React.ReactNode;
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
    <li id={id} className="scroll-mt-20">
      <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-medium">{title}</h2>
            {badge}
          </div>
          <div className="mt-0.5 truncate text-sm text-muted-foreground">{summary}</div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} aria-label={`Modifier : ${title}`} className="self-start sm:self-auto">
          <Pencil aria-hidden />
          Modifier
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
