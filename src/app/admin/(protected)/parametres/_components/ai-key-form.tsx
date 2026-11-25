"use client";

// Clé API OpenAI du magasin : état (masqué), saisie / remplacement, test, suppression.
// Le navigateur ne reçoit JAMAIS la clé enregistrée : seulement ses 4 derniers caractères (props.last4).
// La clé tapée part au serveur uniquement au clic sur « Enregistrer » ou « Tester la clé ».
import { useRef, useState, useTransition } from "react";
import { CircleAlert, CircleCheck, KeyRound, Loader2, PlugZap, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAiApiKeyAction, saveAiApiKeyAction, testAiApiKeyAction, type ApiKeyActionResult } from "@/server/ai/key-actions";

export type AiKeyStatus = {
  /** admin = saisie ici ; env = fournie par l'installation (.env du serveur) ; null = aucune. */
  source: "admin" | "env" | null;
  last4: string | null;
  /** Date d'enregistrement (ISO), clé de l'admin uniquement. */
  updatedAt: string | null;
  /** Clé enregistrée mais illisible par le serveur : à ressaisir. */
  unreadable: boolean;
};

const MASK = "••••••••";
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Casablanca" });
const NO_ANSWER: ApiKeyActionResult = { ok: false, message: "Pas de réponse du serveur. Vérifiez votre connexion internet et réessayez." };

function StatusLine({ status }: { status: AiKeyStatus }) {
  const masked = <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs tracking-wider">{MASK}{status.last4}</code>;
  if (status.unreadable) {
    return (
      <p className="flex items-start gap-2 text-amber-800">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        La clé enregistrée ne peut plus être lue par le serveur. Collez-la de nouveau ci-dessous puis enregistrez-la.
      </p>
    );
  }
  if (status.source === "admin") {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <CircleCheck className="size-4 text-emerald-600" aria-hidden />
        <span className="font-medium">Clé configurée</span>
        {masked}
        {status.updatedAt && <span className="text-muted-foreground">· enregistrée le {dateFormat.format(new Date(status.updatedAt))}</span>}
      </p>
    );
  }
  if (status.source === "env") {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <CircleCheck className="size-4 text-emerald-600" aria-hidden />
        <span className="font-medium">Clé configurée</span>
        {masked}
        <span className="text-muted-foreground">· fournie à l&apos;installation du site. Vous pouvez la remplacer par la vôtre.</span>
      </p>
    );
  }
  return (
    <p className="flex items-start gap-2 text-amber-800">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      Aucune clé configurée : l&apos;assistant IA ne peut pas rédiger les fiches produits.
    </p>
  );
}

export function AiKeyForm({ status }: { status: AiKeyStatus }) {
  const [value, setValue] = useState("");
  const [result, setResult] = useState<ApiKeyActionResult | null>(null);
  const [busy, setBusy] = useState<"save" | "test" | "delete" | null>(null);
  const [, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const hasKey = status.source !== null && !status.unreadable;

  const run = (kind: "save" | "test" | "delete", action: () => Promise<ApiKeyActionResult>, onSuccess?: () => void) => {
    setBusy(kind);
    setResult(null);
    startTransition(async () => {
      let outcome: ApiKeyActionResult;
      try {
        outcome = await action();
      } catch {
        outcome = NO_ANSWER;
      }
      setBusy(null);
      if (kind === "test") setResult(outcome);
      else if (outcome.ok) {
        toast.success(outcome.message);
        onSuccess?.();
      } else setResult(outcome);
    });
  };
  const withKey = () => {
    const data = new FormData();
    data.set("apiKey", value);
    return data;
  };

  return (
    <section aria-labelledby="ai-key-title" className="grid gap-3 rounded-lg border p-4">
      <h3 id="ai-key-title" className="flex items-center gap-2 font-medium">
        <KeyRound className="size-4" aria-hidden />
        Clé API OpenAI
      </h3>
      <StatusLine status={status} />

      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) {
            setResult({ ok: false, message: "Collez votre clé API OpenAI." });
            inputRef.current?.focus();
            return;
          }
          run("save", () => saveAiApiKeyAction(withKey()), () => setValue(""));
        }}
      >
        <Label htmlFor="ai-api-key">{hasKey ? "Remplacer la clé" : "Votre clé API"}</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            ref={inputRef}
            id="ai-api-key"
            name="apiKey"
            type="password"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setResult(null);
            }}
            placeholder="sk-…"
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            maxLength={500}
            disabled={busy !== null}
            aria-describedby="ai-api-key-hint ai-api-key-result"
            className="min-w-0 flex-1 basis-64 font-mono"
          />
          <Button type="submit" disabled={busy !== null}>
            {busy === "save" && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Enregistrer
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null || (!value.trim() && !hasKey)}
            onClick={() => run("test", () => testAiApiKeyAction(withKey()))}
            title={value.trim() ? "Teste la clé saisie, sans l'enregistrer" : "Teste la clé enregistrée"}
          >
            {busy === "test" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <PlugZap className="size-4" aria-hidden />}
            Tester la clé
          </Button>
        </div>
        <p id="ai-api-key-hint" className="text-xs text-muted-foreground">
          À créer sur platform.openai.com › API keys (compte OpenAI du magasin, différent de l&apos;abonnement ChatGPT).
          {value.trim() ? " « Tester la clé » vérifie la clé saisie avant de l'enregistrer." : hasKey ? " « Tester la clé » vérifie la clé enregistrée." : ""}{" "}
          La clé est enregistrée chiffrée et n&apos;est plus jamais affichée en entier.
        </p>
        <div id="ai-api-key-result" aria-live="polite">
          {result && (
            <p
              role={result.ok ? undefined : "alert"}
              className={`flex items-start gap-1.5 break-words text-sm ${result.ok ? "text-emerald-700" : "accountAction" in result && result.accountAction ? "text-amber-800" : "text-destructive"}`}
            >
              {result.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
              <span>{result.message}</span>
            </p>
          )}
        </div>
      </form>

      {status.source === "admin" && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="ghost" size="sm" disabled={busy !== null} className="justify-self-start text-destructive hover:text-destructive">
              {busy === "delete" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Trash2 className="size-3.5" aria-hidden />}
              Supprimer la clé enregistrée
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Supprimer la clé API ?</AlertDialogTitle>
              <AlertDialogDescription>
                L&apos;assistant IA ne pourra plus rédiger les fiches produits tant qu&apos;une nouvelle clé n&apos;est pas enregistrée
                (sauf clé fournie à l&apos;installation du site). La clé reste valable sur votre compte OpenAI.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annuler</AlertDialogCancel>
              <AlertDialogAction onClick={() => run("delete", () => deleteAiApiKeyAction())}>Supprimer</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </section>
  );
}
