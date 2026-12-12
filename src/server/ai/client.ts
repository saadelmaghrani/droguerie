// Configuration et client OpenAI. Côté SERVEUR uniquement : "server-only" fait échouer la
// compilation si ce fichier est importé par un composant navigateur. La clé (base chiffrée ou .env)
// ne quitte jamais le serveur : le navigateur ne reçoit au plus que ses 4 derniers caractères.
import "server-only";

import OpenAI from "openai";
import { isDemoClientStage } from "@/lib/demo-stage";
import { decryptSecret } from "@/server/crypto/secret-box";
import { AiError } from "./errors";
import { inspectApiKey, keyHint } from "./key-check";

/** Modèle par défaut : le plus économique, lit les photos (≈ 0,001 $ par fiche). Modifiable via OPENAI_MODEL. */
export const DEFAULT_OPENAI_MODEL = "gpt-6-luna";

/** Plafond mensuel des dépenses IA DU SITE, en dollars (en plus du plafond du compte OpenAI). */
export function aiMonthlyBudgetUsd(): number {
  const value = Number.parseFloat(process.env.AI_MONTHLY_BUDGET_USD ?? "");
  return Number.isFinite(value) && value >= 0 ? value : 10;
}

export function aiModel(): string {
  return process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
}

/**
 * Recherche web du modèle texte (outil OpenAI « web_search ») pour aligner nom, dimensions et caractéristiques sur les
 * fiches réelles quand une marque ou une référence est lisible. OPENAI_WEB_SEARCH=off pour la couper (défaut : auto).
 */
export function aiWebSearchEnabled(): boolean {
  return process.env.OPENAI_WEB_SEARCH?.trim().toLowerCase() !== "off";
}

export type TextReasoningEffort = "none" | "low" | "medium" | "high";
/**
 * Effort de « réflexion » du modèle texte (nom, description, catégorie). Par défaut « low » : mesuré 2 fois plus
 * rapide que le réglage du modèle (medium), même catégorie choisie, description complète (docs/ai.md › Vitesse).
 * OPENAI_REASONING_EFFORT = none | low | medium | high ; « default » : réglage du modèle (paramètre non envoyé).
 */
export function aiReasoningEffort(): TextReasoningEffort | null {
  const value = process.env.OPENAI_REASONING_EFFORT?.trim().toLowerCase();
  if (value === "default") return null;
  return value === "none" || value === "low" || value === "medium" || value === "high" ? value : "low";
}

/** AI_ENABLED du .env : repli tant que l'interrupteur n'a jamais été réglé dans l'admin. */
export function aiEnabledFromEnv(): boolean {
  return process.env.AI_ENABLED?.trim().toLowerCase() === "true";
}

/**
 * Interrupteur général de l'IA (bouton « Générer avec l'IA » de la page Nouveau produit).
 * Réglé par le magasin dans Paramètres › Assistant IA (prioritaire) ; sinon AI_ENABLED du .env
 * (en pause par défaut). Relu à chaque appel : effet immédiat. Le reste du site n'en dépend pas.
 */
export async function aiEnabledSetting(): Promise<{ enabled: boolean; source: "admin" | "env" }> {
  const { prisma } = await import("@/lib/prisma");
  const row = await prisma.storeSettings.findUnique({ where: { id: 1 }, select: { aiEnabled: true } });
  return row?.aiEnabled === null || row?.aiEnabled === undefined
    ? { enabled: aiEnabledFromEnv(), source: "env" }
    : { enabled: row.aiEnabled, source: "admin" };
}

/** Mode présentation client (DEMO_CLIENT_STAGE) : IA masquée et refusée, quel que soit le réglage. */
export async function isAiFeatureEnabled(): Promise<boolean> {
  if (isDemoClientStage()) return false;
  return (await aiEnabledSetting()).enabled;
}

export type ApiKeySource = "admin" | "env";

/**
 * Clé OpenAI à utiliser, par ordre de priorité :
 *   1. clé saisie dans l'admin (Paramètres › Assistant IA), chiffrée en base ;
 *   2. sinon OPENAI_API_KEY du .env (repli, ex. installation par le prestataire) ;
 *   3. sinon aucune (key = null).
 * `unreadable` : une clé est enregistrée mais ne peut plus être déchiffrée (APP_ENCRYPTION_KEY changée
 * ou absente) — PAS de repli sur le .env dans ce cas : l'admin doit la saisir de nouveau.
 * Relue à chaque appel (une requête légère) : une clé changée dans l'admin sert immédiatement.
 */
export type ResolvedApiKey = { key: string | null; source: ApiKeySource | null; last4: string | null; updatedAt: Date | null; unreadable: boolean };

export async function resolveApiKey(): Promise<ResolvedApiKey> {
  // Import à la demande : les tests des fonctions IA (sans base de données) peuvent importer ce module.
  const { prisma } = await import("@/lib/prisma");
  const row = await prisma.storeSettings.findUnique({
    where: { id: 1 },
    select: { openaiApiKeyEncrypted: true, openaiApiKeyLast4: true, openaiApiKeyUpdatedAt: true },
  });
  if (row?.openaiApiKeyEncrypted) {
    const key = decryptSecret(row.openaiApiKeyEncrypted);
    return { key, source: "admin", last4: row.openaiApiKeyLast4, updatedAt: row.openaiApiKeyUpdatedAt, unreadable: key === null };
  }
  const env = process.env.OPENAI_API_KEY?.trim();
  return env
    ? { key: env, source: "env", last4: env.slice(-4), updatedAt: null, unreadable: false }
    : { key: null, source: null, last4: null, updatedAt: null, unreadable: false };
}

export async function isAiConfigured(): Promise<boolean> {
  const { key } = await resolveApiKey();
  return inspectApiKey(key).ok;
}

/** « sk-…abcd » de la clé utilisée en ce moment (null si absente) : pour savoir QUELLE clé a échoué. */
export async function currentKeyHint(): Promise<string | null> {
  const { key } = await resolveApiKey();
  return key ? keyHint(key) : null;
}

/** Client pour une clé précise, sans cache (ex. « Tester la clé » avant de l'enregistrer). */
export function createOpenAiClient(apiKey: string): OpenAI {
  return new OpenAI({
    apiKey,
    timeout: 60_000,
    // Le SDK réessaie déjà les erreurs passagères (429 de débit, 5xx). Une seule nouvelle tentative :
    // réessayer un crédit épuisé ne sert à rien et ralentirait le message d'erreur.
    maxRetries: 1,
  });
}

let client: OpenAI | null = null;
let clientKey: string | null = null;

/**
 * Client OpenAI avec la clé résolue ci-dessus. Lève AiError("not_configured") si aucune clé,
 * AiError("key_unreadable") si la clé enregistrée est indéchiffrable, AiError("malformed_key") si elle est
 * visiblement mal recopiée (rien n'est alors envoyé à OpenAI). Si la clé change, un nouveau client est créé.
 */
export async function openai(): Promise<OpenAI> {
  const resolved = await resolveApiKey();
  if (resolved.unreadable) throw new AiError("key_unreadable", "clé enregistrée dans l'admin indéchiffrable");
  const check = inspectApiKey(resolved.key);
  if (!check.ok) throw new AiError(check.issue === "missing" ? "not_configured" : "malformed_key", `${check.issue} (source : ${resolved.source ?? "aucune"})`);
  const apiKey = resolved.key!.trim();
  if (!client || clientKey !== apiKey) {
    client = createOpenAiClient(apiKey);
    clientKey = apiKey;
  }
  return client;
}
