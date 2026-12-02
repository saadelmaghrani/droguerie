"use client";

// Bouton ☰ du menu mobile. Le panneau (Radix Dialog, mobile-menu-sheet.tsx) n'est téléchargé qu'au premier
// usage, préchargé dès que le doigt ou la souris approche du bouton (ouverture sans attente perceptible).
import dynamic from "next/dynamic";
import { useRef, useState, type ReactNode } from "react";
import { Menu } from "lucide-react";

const loadSheet = () => import("./mobile-menu-sheet");
const MobileMenuSheet = dynamic(loadSheet, { ssr: false });

export function MobileMenuButton({ storeName, children }: { storeName: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const preload = () => void loadSheet();
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Ouvrir le menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={preload}
        onTouchStart={preload}
        onFocus={preload}
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
        className="inline-flex size-10 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-[var(--brand)] md:hidden"
      >
        <Menu className="size-5" aria-hidden />
      </button>
      {mounted && (
        <MobileMenuSheet open={open} onOpenChange={setOpen} title={storeName} onClosed={() => buttonRef.current?.focus()}>
          {children}
        </MobileMenuSheet>
      )}
    </>
  );
}
