"use client";

// Éditeur du bandeau d'annonce (Paramètres › Bandeau d'annonce) : messages (texte, lien facultatif, actif),
// ordre (flèches ↑ ↓), suppression, couleurs, défilement automatique, aperçu en direct.
// Tout est enregistré d'un coup par « Enregistrer » (une transaction côté serveur) ; « Fermer » abandonne les
// modifications non enregistrées (la fenêtre garde son état tant que la page n'est pas rechargée).
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AnnouncementBar } from "@/components/site/announcement-bar";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  ANNOUNCEMENT_LINK_MAX,
  ANNOUNCEMENT_MAX_COUNT,
  ANNOUNCEMENT_DEFAULT_SECONDS,
  ANNOUNCEMENT_MAX_SECONDS,
  ANNOUNCEMENT_MIN_SECONDS,
  ANNOUNCEMENT_TEXT_MAX,
  type AnnouncementInput,
} from "@/lib/announcements";
import { isHexColor } from "@/lib/color";
import { saveAnnouncementsAction } from "@/server/announcements/actions";
import { SettingsDialogBody, SettingsDialogFooter } from "./settings-row";

/** Couleur libre. Vide = couleur du site (le sélecteur montre alors la couleur du site, sans rien enregistrer). */
function ColorField({ id, label, value, fallback, onChange }: { id: string; label: string; value: string; fallback: string; onChange: (v: string) => void }) {
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex min-w-0 items-center gap-2">
        <input
          type="color"
          aria-label={`${label} (sélecteur)`}
          value={isHexColor(value) ? value : fallback}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
        />
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value.trim())} maxLength={7} placeholder="Couleur du site" className="min-w-0 flex-1 font-mono" spellCheck={false} />
      </div>
      {value !== "" && (
        <button type="button" onClick={() => onChange("")} className="w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
          Utiliser la couleur du site
        </button>
      )}
    </div>
  );
}

export function AnnouncementsEditor({
  initialItems,
  initialBgColor,
  initialTextColor,
  initialRotation,
  themeBgColor,
  themeTextColor,
}: {
  initialItems: AnnouncementInput[];
  initialBgColor: string;
  initialTextColor: string;
  initialRotation: number;
  /** Couleurs du site, utilisées quand aucune couleur n'est choisie (aperçu et sélecteurs). */
  themeBgColor: string;
  themeTextColor: string;
}) {
  const [items, setItems] = useState(initialItems);
  const [bg, setBg] = useState(initialBgColor);
  const [fg, setFg] = useState(initialTextColor);
  // Défilement automatique : interrupteur + curseur. Enregistré en secondes (0 = coupé).
  const [auto, setAuto] = useState(initialRotation > 0);
  const [seconds, setSeconds] = useState(initialRotation > 0 ? initialRotation : ANNOUNCEMENT_DEFAULT_SECONDS);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const patch = (index: number, change: Partial<AnnouncementInput>) => setItems((list) => list.map((it, i) => (i === index ? { ...it, ...change } : it)));
  const move = (index: number, delta: -1 | 1) =>
    setItems((list) => {
      const target = index + delta;
      if (target < 0 || target >= list.length) return list;
      const next = [...list];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });

  const save = () =>
    startTransition(async () => {
      setError(null);
      try {
        const result = await saveAnnouncementsAction({ items, bgColor: bg, textColor: fg, rotationSeconds: auto ? seconds : 0 });
        if (result.ok) toast.success(result.message);
        else setError(result.message);
      } catch {
        setError("Enregistrement impossible. Vérifiez la connexion et réessayez.");
      }
    });

  const previewItems = items.filter((i) => i.isActive && i.text.trim()).map((i) => ({ id: i.id, text: i.text.trim(), linkUrl: null }));
  const colorsOk = (bg === "" || isHexColor(bg)) && (fg === "" || isHexColor(fg));

  return (
    <>
      <SettingsDialogBody className="gap-4 px-4 sm:px-6">
        <div className="grid gap-1.5">
          <p className="text-sm font-medium">Aperçu</p>
          {previewItems.length && colorsOk ? (
            <div className="overflow-hidden rounded-lg border">
              <AnnouncementBar items={previewItems} bgColor={bg || themeBgColor} textColor={fg || themeTextColor} rotationSeconds={0} preview />
            </div>
          ) : (
            <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
              {colorsOk ? "Aucun message actif : le bandeau est masqué sur le site." : "Couleur invalide (format #RRGGBB)."}
            </p>
          )}
        </div>

        <ol className="grid gap-3" aria-label="Messages du bandeau">
          {items.map((item, index) => (
            <li key={item.id} className="grid min-w-0 gap-2 rounded-lg border p-3" data-announcement-item>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Message {index + 1}</span>
                <div className="flex items-center gap-1">
                  <label className="mr-2 flex items-center gap-2 text-xs text-muted-foreground">
                    Affiché
                    <Switch checked={item.isActive} onCheckedChange={(v) => patch(index, { isActive: v })} aria-label={`Message ${index + 1} affiché`} />
                  </label>
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Monter">
                    <ArrowUp />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => move(index, 1)} disabled={index === items.length - 1} aria-label="Descendre">
                    <ArrowDown />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setItems((l) => l.filter((_, i) => i !== index))} aria-label="Supprimer le message">
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <Input
                value={item.text}
                onChange={(e) => patch(index, { text: e.target.value })}
                maxLength={ANNOUNCEMENT_TEXT_MAX}
                placeholder="Ex. Livraison gratuite à partir de 500 DH"
                aria-label={`Texte du message ${index + 1}`}
              />
              <Input
                value={item.linkUrl}
                onChange={(e) => patch(index, { linkUrl: e.target.value })}
                maxLength={ANNOUNCEMENT_LINK_MAX}
                placeholder="Lien facultatif : /produits ou https://…"
                aria-label={`Lien du message ${index + 1}`}
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
              />
            </li>
          ))}
        </ol>
        {items.length === 0 && <p className="text-sm text-muted-foreground">Aucun message. Ajoutez-en un pour afficher le bandeau.</p>}
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() => setItems((l) => [...l, { id: crypto.randomUUID(), text: "", linkUrl: "", isActive: true }])}
            disabled={items.length >= ANNOUNCEMENT_MAX_COUNT}
          >
            <Plus /> Ajouter un message
          </Button>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2">
          <ColorField id="ann-bg" label="Couleur du fond" value={bg} fallback={themeBgColor} onChange={setBg} />
          <ColorField id="ann-fg" label="Couleur du texte" value={fg} fallback={themeTextColor} onChange={setFg} />
          <div className="grid min-w-0 gap-2 sm:col-span-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="ann-auto">Défilement automatique</Label>
              <Switch id="ann-auto" checked={auto} onCheckedChange={setAuto} aria-label="Défilement automatique" />
            </div>
            <div className="flex min-w-0 items-center gap-3">
              <input
                id="ann-rotation"
                type="range"
                min={ANNOUNCEMENT_MIN_SECONDS}
                max={ANNOUNCEMENT_MAX_SECONDS}
                step={1}
                value={seconds}
                disabled={!auto}
                onChange={(e) => setSeconds(Number(e.target.value))}
                aria-label="Délai entre deux messages, en secondes"
                aria-valuetext={`${seconds} secondes`}
                className="h-2 min-w-0 flex-1 cursor-pointer accent-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
              />
              <output htmlFor="ann-rotation" className="w-9 shrink-0 text-right text-sm font-medium tabular-nums" data-announcement-seconds>
                {seconds}s
              </output>
            </div>
            <p className="text-xs text-muted-foreground">
              {auto ? `Le message change toutes les ${seconds} secondes.` : "Défilement coupé : on change de message avec les flèches."} Les flèches restent disponibles dès qu&apos;il y a plusieurs messages.
            </p>
          </div>
        </div>
        {error && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </SettingsDialogBody>
      <SettingsDialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Fermer
          </Button>
        </DialogClose>
        <Button type="button" onClick={save} disabled={pending} data-announcements-save>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </SettingsDialogFooter>
    </>
  );
}
