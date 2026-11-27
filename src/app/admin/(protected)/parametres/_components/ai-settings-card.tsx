// Ligne « Assistant IA » des Paramètres (liste compacte) : résumé (activé ou non, clé masquée, coût du mois)
// et, dans sa fenêtre d'édition, l'interrupteur, la clé API, la consommation et la dernière alerte,
// en langage simple pour le commerçant. Composant serveur.
// AUCUN détail technique ici (fichier de configuration, variable, code HTTP) : le diagnostic
// complet est écrit dans le journal du serveur (démarrage : instrumentation.ts ; erreurs : logAiError).
// La clé elle-même ne sort JAMAIS d'ici : seuls source / 4 derniers caractères / date sont transmis.
import { CircleCheck, CircleX, Sparkles, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { aiEnabledSetting, aiMonthlyBudgetUsd, resolveApiKey } from "@/server/ai/client";
import { AI_MESSAGES, KEY_ERROR_KINDS } from "@/server/ai/errors";
import { inspectApiKey } from "@/server/ai/key-check";
import { getAiUsageSummary } from "@/server/ai/product-text";
import { AiKeyForm } from "./ai-key-form";
import { AiToggle } from "./ai-toggle";
import { SettingsRow, SettingsDialogBody, SettingsDialogFooter } from "./settings-row";

const usd = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Casablanca" });
const longDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Casablanca" });

export async function AiSettingsRow() {
  const { enabled } = await aiEnabledSetting();
  const resolved = await resolveApiKey();
  const check = inspectApiKey(resolved.key);
  const ready = check.ok && !resolved.unreadable;
  const usage = await getAiUsageSummary(ready);
  const lastError = usage.lastAccountError;
  // L'échec enregistré concernait une AUTRE clé que celle installée maintenant : il est réglé, on ne l'affiche plus.
  const outdated = Boolean(
    lastError && KEY_ERROR_KINDS.includes(lastError.kind) && (lastError.keyHint ? check.hint && lastError.keyHint !== check.hint : ready),
  );
  const budget = aiMonthlyBudgetUsd();
  const budgetUsed = budget > 0 ? Math.min(100, Math.round((usage.monthCostUsd / budget) * 100)) : 100;

  const alert = enabled && lastError && !outdated;
  const summary = [
    enabled ? (ready ? "Activé" : "Activé, mais sans clé valide") : "Désactivé",
    resolved.source && !resolved.unreadable ? `clé ••••${resolved.last4}` : "aucune clé",
    enabled && ready ? `${usd.format(usage.monthCostUsd)} ce mois-ci` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <SettingsRow
      id="ia"
      title="Assistant IA"
      description="Activation, clé API OpenAI du magasin et consommation du mois."
      summary={summary}
      icon={<Sparkles aria-hidden />}
      actionLabel="Configurer l'assistant IA"
      badge={
        alert || (enabled && !ready) ? (
          <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">
            {enabled && !ready ? "Clé à renseigner" : "Alerte"}
          </Badge>
        ) : null
      }
    >
      <SettingsDialogBody className="gap-4">
        <AiToggle enabled={enabled} />
        {!enabled ? null : ready ? (
          <p className="flex items-center gap-2 font-medium">
            <CircleCheck className="size-4 text-emerald-600" aria-hidden />
            Assistant IA activé
          </p>
        ) : (
          <p className="flex items-start gap-2 font-medium">
            <CircleX className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>
              Assistant IA indisponible : aucune clé API valide.{" "}
              <span className="font-normal text-muted-foreground">
                Ajoutez votre clé ci-dessous. En attendant, vos produits se créent et se modifient normalement à la main.
              </span>
            </span>
          </p>
        )}

        {alert && lastError && (
          <div role="alert" className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="break-words">
              Dernier essai ({date.format(lastError.at)}) : {AI_MESSAGES[lastError.kind]}
            </span>
          </div>
        )}

        {enabled && ready && (
          <dl className="grid grid-cols-2 gap-3 sm:max-w-md">
            <div className="rounded-lg bg-muted/50 p-3">
              <dt className="text-xs text-muted-foreground">Utilisations ce mois-ci</dt>
              <dd className="text-lg font-semibold tabular-nums">{usage.monthCount}</dd>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <dt className="text-xs text-muted-foreground">Coût estimé ce mois-ci</dt>
              <dd className="text-lg font-semibold tabular-nums">
                {usd.format(usage.monthCostUsd)} <span className="text-sm font-normal text-muted-foreground">/ {usd.format(budget)}</span>
              </dd>
              <dd className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-label={`Plafond utilisé à ${budgetUsed} %`}>
                <div className={budgetUsed >= 90 ? "h-full bg-amber-500" : "h-full bg-emerald-500"} style={{ width: `${budgetUsed}%` }} />
              </dd>
            </div>
          </dl>
        )}

        <AiKeyForm
          status={{
            source: resolved.source,
            last4: resolved.last4,
            updatedAtLabel: resolved.updatedAt ? longDate.format(resolved.updatedAt) : null,
            unreadable: resolved.unreadable,
          }}
        />

        {enabled && (
          <details className="rounded-lg border px-3 py-2">
            <summary className="cursor-pointer font-medium">Comment fonctionne la facturation ?</summary>
            <ul className="mt-2 grid list-disc gap-1.5 pl-5 text-muted-foreground">
              <li>
                L&apos;assistant utilise le compte OpenAI <strong>du magasin</strong> (platform.openai.com). C&apos;est un compte
                différent de l&apos;abonnement ChatGPT (Plus, Pro…).
              </li>
              <li>Paiement à l&apos;utilisation : on ajoute du crédit au compte et chaque proposition coûte quelques centimes.</li>
              <li>
                Double sécurité : le site s&apos;arrête de lui-même au plafond mensuel ci-dessus. Un plafond peut aussi être fixé sur le
                compte OpenAI.
              </li>
              <li>Ordre de grandeur : nom + description ≈ 0,001 $ par produit ; photos IA (option) ≈ 0,10 $ par produit. Photos fond blanc et montages : gratuits.</li>
              <li>Le coût affiché ici est une estimation ; le montant exact est sur le tableau de bord OpenAI.</li>
              <li>Si l&apos;assistant est indisponible, rien n&apos;est bloqué : remplissez simplement la fiche à la main.</li>
            </ul>
          </details>
        )}
      </SettingsDialogBody>
      <SettingsDialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Fermer
          </Button>
        </DialogClose>
      </SettingsDialogFooter>
    </SettingsRow>
  );
}
