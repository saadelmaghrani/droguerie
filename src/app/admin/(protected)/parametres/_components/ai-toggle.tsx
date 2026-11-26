"use client";

// Interrupteur « Activer l'assistant IA » (Paramètres › Assistant IA). Enregistré immédiatement,
// prioritaire sur AI_ENABLED du .env. Désactivé : la page Nouveau produit n'affiche plus « Générer avec l'IA ».
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { setAiEnabledAction } from "@/server/ai/key-actions";

export function AiToggle({ enabled }: { enabled: boolean }) {
  const [isPending, startTransition] = useTransition();
  const [checked, setChecked] = useOptimistic(enabled);

  const change = (next: boolean) =>
    startTransition(async () => {
      setChecked(next);
      try {
        const result = await setAiEnabledAction(next);
        if (result.ok) toast.success(result.message);
        else toast.error(result.message);
      } catch {
        toast.error("Enregistrement impossible. Vérifiez la connexion et réessayez.");
      }
    });

  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
      <div className="grid gap-1">
        <Label htmlFor="ai-enabled">Activer l&apos;assistant IA</Label>
        <p className="text-xs text-muted-foreground">
          Affiche « Générer avec l&apos;IA » sur la page Nouveau produit (photos et texte proposés à partir d&apos;une photo).
          Désactivé, tout se fait à la main.
        </p>
      </div>
      <Switch id="ai-enabled" checked={checked} onCheckedChange={change} disabled={isPending} />
    </div>
  );
}
