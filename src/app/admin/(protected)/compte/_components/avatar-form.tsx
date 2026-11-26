"use client";

// Photo de profil (cercle en bas du menu admin) : aperçu, envoi / remplacement, retrait (retour aux initiales).
// Enregistrée immédiatement, comme le logo dans Paramètres.
import { useTransition } from "react";
import { toast } from "sonner";
import { ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { removeAvatar, uploadAvatar } from "@/server/auth/avatar-actions";
import { AdminAvatar } from "../../_components/admin-avatar";
import { useImagePicker } from "../../_components/image-dropzone";

export function AvatarForm({ name, avatarKey }: { name: string; avatarKey: string | null }) {
  const [isPending, startTransition] = useTransition();
  const run = (action: () => Promise<{ ok: boolean; message: string }>) =>
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) toast.success(result.message);
        else toast.error(result.message);
      } catch {
        toast.error("Envoi impossible. Vérifiez la connexion et réessayez.");
      }
    });
  const picker = useImagePicker((file) => {
    const data = new FormData();
    data.set("file", file);
    run(() => uploadAvatar(data));
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Photo de profil</CardTitle>
        <CardDescription>Affichée dans le cercle en bas du menu. Sans photo, vos initiales sont utilisées.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <div className="relative">
          <AdminAvatar name={name} avatarKey={avatarKey} className="size-20 text-xl" />
          {isPending && (
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
              <Loader2 className="size-5 animate-spin" aria-label="Traitement en cours" />
            </span>
          )}
        </div>
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            {picker.input}
            <Button type="button" variant="outline" size="sm" onClick={picker.open} disabled={isPending}>
              {avatarKey ? <RefreshCw className="size-3.5" aria-hidden /> : <ImagePlus className="size-3.5" aria-hidden />}
              {avatarKey ? "Remplacer" : "Choisir une photo"}
            </Button>
            {avatarKey && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => run(removeAvatar)}
                disabled={isPending}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="size-3.5" aria-hidden />
                Retirer
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">JPEG, PNG ou WebP, 200 × 200 px minimum. Recadrée en carré automatiquement.</p>
        </div>
      </CardContent>
    </Card>
  );
}
