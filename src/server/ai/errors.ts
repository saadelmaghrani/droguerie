// Erreurs OpenAI → message clair pour l'administrateur, avec l'action à faire.
// Sans "server-only" : logique pure, testée par errors.test.ts.
// Codes documentés : https://developers.openai.com/api/docs/guides/error-codes
import { APIConnectionError, APIError } from "openai";

export type AiErrorKind =
  | "not_configured" // aucune clé (ni dans l'admin, ni dans le .env)
  | "malformed_key" // clé présente mais mal formatée (guillemets, espaces…) : jamais envoyée à OpenAI
  | "key_unreadable" // clé enregistrée dans l'admin mais indéchiffrable (APP_ENCRYPTION_KEY changée)
  | "invalid_key" // 401 : clé fausse, supprimée ou révoquée
  | "expired_key" // 401 « expired_secret_key » : clé expirée
  | "forbidden" // 403 : pays non pris en charge, droits de la clé
  | "billing" // 429 : crédit épuisé → recharger le compte
  | "spend_limit" // 429 : plafond de dépenses atteint → relever la limite
  | "rate_limit" // 429 : trop de demandes → réessayer plus tard
  | "model" // modèle inconnu ou non autorisé (OPENAI_MODEL)
  | "unavailable" // 5xx : OpenAI indisponible
  | "network" // le serveur n'arrive pas à joindre OpenAI
  | "bad_response" // réponse inutilisable (refus, coupée, JSON invalide)
  | "cutout_unavailable" // modèle de détourage non installé sur le serveur
  | "no_subject" // aucun produit net détecté sur la photo
  | "budget"; // plafond mensuel du site atteint (AI_MONTHLY_BUDGET_USD)

const MANUAL = "Vous pouvez remplir la fiche manuellement.";
const UNAVAILABLE = `L'assistant IA n'est pas disponible pour le moment. ${MANUAL} Si cela dure, contactez votre prestataire.`;
const SETTINGS = "Paramètres › Assistant IA";

/**
 * Messages AFFICHÉS dans l'admin : langage simple pour le commerçant, toujours une solution manuelle.
 * Problème de clé : le commerçant la gère lui-même → on lui dit où la corriger (Paramètres).
 * Aucun détail technique (fichier de configuration, nom de variable, code HTTP, commande) :
 * ceux-ci sont dans TECH_HINTS, écrits uniquement dans le journal du serveur (logAiError).
 */
export const AI_MESSAGES: Record<AiErrorKind, string> = {
  not_configured: `Aucune clé API OpenAI n'est configurée. Renseignez-la dans ${SETTINGS}. ${MANUAL}`,
  malformed_key: `La clé API OpenAI enregistrée est mal recopiée. Corrigez-la dans ${SETTINGS}. ${MANUAL}`,
  key_unreadable: `La clé API OpenAI enregistrée ne peut plus être lue. Saisissez-la de nouveau dans ${SETTINGS}. ${MANUAL}`,
  invalid_key: `La clé API OpenAI est refusée par OpenAI (fausse, supprimée ou désactivée). Créez une nouvelle clé sur platform.openai.com puis enregistrez-la dans ${SETTINGS}. ${MANUAL}`,
  expired_key: `La clé API OpenAI a expiré. Créez une nouvelle clé sur platform.openai.com puis enregistrez-la dans ${SETTINGS}. ${MANUAL}`,
  forbidden: UNAVAILABLE,
  model: UNAVAILABLE,
  cutout_unavailable: UNAVAILABLE,
  billing: `Le crédit de l'assistant IA est épuisé. ${MANUAL} L'IA refonctionnera après la recharge du compte (contactez votre prestataire si besoin).`,
  spend_limit: `La limite de dépenses de l'assistant IA est atteinte. ${MANUAL} L'IA refonctionnera le mois prochain ou après relèvement de la limite.`,
  budget: `Le plafond mensuel de l'assistant IA est atteint. ${MANUAL} L'IA sera de nouveau disponible le mois prochain.`,
  rate_limit: `L'assistant IA est très sollicité. Patientez une minute puis réessayez, ou remplissez la fiche manuellement.`,
  unavailable: `Service IA temporairement indisponible. Veuillez réessayer dans quelques minutes ou remplir la fiche manuellement.`,
  network: `Service IA temporairement injoignable. Veuillez réessayer dans quelques minutes ou remplir la fiche manuellement.`,
  bad_response: `L'IA n'a pas pu proposer de résultat cette fois-ci. Réessayez, ou remplissez la fiche manuellement.`,
  no_subject:
    "Détourage automatique impossible sur cette photo (emballage imprimé ou transparent, fond chargé ou produit peu net) : votre photo d'origine reste disponible. Pour une photo fond blanc, reprenez le produit seul, bien centré, sur un fond uni.",
};

const KEYS_URL = "https://platform.openai.com/api-keys";
const RESTART = "puis recharger la config (npm run dev : automatique ; production : redémarrer le site)";
const NEW_KEY = `nouvelle clé sur ${KEYS_URL}, à enregistrer dans Paramètres › Assistant IA (prioritaire) ou OPENAI_API_KEY du .env`;

/** Consigne technique pour le développeur / prestataire — JOURNAL SERVEUR UNIQUEMENT, jamais affichée. */
export const TECH_HINTS: Record<AiErrorKind, string> = {
  not_configured: `Aucune clé : la saisir dans Paramètres › Assistant IA, ou OPENAI_API_KEY dans le .env ${RESTART}`,
  malformed_key: "Clé mal formatée (guillemets, espaces, exemple, coupée) — non envoyée à OpenAI : la corriger dans Paramètres › Assistant IA (ou le .env)",
  key_unreadable: "Clé de l'admin indéchiffrable : APP_ENCRYPTION_KEY absente ou changée depuis l'enregistrement → remettre l'ancienne valeur, ou ressaisir la clé dans Paramètres › Assistant IA",
  invalid_key: `HTTP 401 clé refusée (fausse/supprimée/révoquée) : ${NEW_KEY}`,
  expired_key: `HTTP 401 expired_secret_key : ${NEW_KEY}`,
  forbidden: "HTTP 403 : pays non pris en charge ou permissions insuffisantes de la clé (platform.openai.com)",
  billing: "HTTP 429 insufficient_quota : recharger le crédit (platform.openai.com › Billing)",
  spend_limit: "HTTP 429 *_spend_limit_exceeded : relever la limite (platform.openai.com › Limits)",
  rate_limit: "HTTP 429 rate limit : trop de requêtes, réessayer",
  model: "OPENAI_MODEL / OPENAI_IMAGE_MODEL inconnu ou non autorisé pour cette clé : vérifier le .env",
  unavailable: "HTTP 5xx : panne OpenAI (status.openai.com)",
  network: "Connexion à l'API OpenAI impossible depuis le serveur (DNS, pare-feu, internet)",
  bad_response: "Réponse OpenAI inutilisable (refus, coupée, JSON invalide) ou traitement d'image échoué",
  cutout_unavailable: "Modèle de détourage absent : lancer « npm run ai:model » sur le serveur (MODELS_DIR)",
  budget: "Plafond du site atteint : AI_MONTHLY_BUDGET_USD dans le .env",
  no_subject: "Détourage : aucun sujet net détecté",
};

/** Écrit l'erreur complète (type, consigne, détail OpenAI, indice de clé) dans le journal du serveur. */
export function logAiError(context: string, error: AiError, keyHint?: string | null): void {
  const parts = [`[IA] ${context} : ${error.kind}`, TECH_HINTS[error.kind], error.detail, keyHint ? `clé ${keyHint}` : null];
  console.error(parts.filter(Boolean).join(" — "));
}

/** Erreurs liées à la clé elle-même (à corriger dans Paramètres › Assistant IA). */
export const KEY_ERROR_KINDS: AiErrorKind[] = ["not_configured", "malformed_key", "key_unreadable", "invalid_key", "expired_key"];

/** L'administrateur doit agir sur son compte OpenAI ou sa clé (bandeau d'alerte, pas une simple erreur passagère). */
export const ACCOUNT_ACTION_KINDS: AiErrorKind[] = ["not_configured", "malformed_key", "key_unreadable", "invalid_key", "expired_key", "forbidden", "billing", "spend_limit", "model", "budget"];

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    /** Détail technique (journal / historique), jamais montré tel quel. */
    readonly detail?: string,
  ) {
    super(AI_MESSAGES[kind]);
    this.name = "AiError";
  }
}

type ErrorLike = { status?: number; code?: string | null; type?: string; message?: string };

function kindFromApiError({ status, code, type }: ErrorLike): AiErrorKind {
  const c = code ?? "";
  if (status === 401) return c.includes("expired") ? "expired_key" : "invalid_key";
  if (status === 403) return "forbidden";
  if (status === 404 || c === "model_not_found") return "model";
  if (status === 429) {
    if (c === "insufficient_quota" || c === "credit_balance_exhausted" || type === "insufficient_quota") return "billing";
    if (c.endsWith("_spend_limit_exceeded") || c.endsWith("_usage_limit_exceeded")) return "spend_limit";
    return "rate_limit";
  }
  if (status === 400 && (c.includes("model") || /model/i.test(type ?? ""))) return "model";
  if (status !== undefined && status >= 500) return "unavailable";
  return "bad_response";
}

export function classifyOpenAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  // Ordre important : APIConnectionError hérite de APIError.
  if (error instanceof APIConnectionError) return new AiError("network", error.message);
  if (error instanceof APIError) {
    const detail = [error.status, error.code, error.message].filter(Boolean).join(" · ");
    return new AiError(kindFromApiError(error), detail);
  }
  return new AiError("bad_response", error instanceof Error ? error.message : String(error));
}

/** Exporté pour les tests : classification à partir des seuls champs status / code / type. */
export const kindFromErrorFields = kindFromApiError;
