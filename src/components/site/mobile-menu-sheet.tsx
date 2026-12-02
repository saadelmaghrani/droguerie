"use client";

// Panneau latéral du menu mobile (Radix Dialog). Chargé SEULEMENT à la première ouverture (mobile-menu-button.tsx) :
// les visiteurs qui n'ouvrent pas le menu ne téléchargent pas ce code. Le contenu (liens, pictogrammes) est rendu
// par le serveur ; un clic sur un lien referme le panneau.
import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export default function MobileMenuSheet({
  open,
  onOpenChange,
  title,
  onClosed,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Focus rendu au bouton ☰ à la fermeture. */
  onClosed: () => void;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-80 max-w-[85vw] gap-0 bg-white p-0"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onClosed();
        }}
      >
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="text-left">{title}</SheetTitle>
        </SheetHeader>
        {/* Clic sur un lien (navigation) : le panneau se referme. */}
        <div
          className="min-h-0 overflow-y-auto"
          onClick={(event) => {
            if ((event.target as Element).closest("a")) onOpenChange(false);
          }}
        >
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
