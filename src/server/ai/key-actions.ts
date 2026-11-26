"use server";
// Clé API OpenAI gérée par le magasin (Paramètres › Assistant IA). Points d'entrée publics :
// requireAdmin() en premier. La clé reçue n'est JAMAIS renvoyée au navigateur, ni écrite dans le journal :
// seuls ses 4 derniers caractères sont conservés en clair (pour l'afficher masquée : ••••••••abcd).

import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/server/auth/dal";
import { encryptSecret, ENCRYPTION_ENV, isEncryptionConfigured } from "@/server/crypto/secret-box";
import { getStoreSettings } from "@/server/settings/service";
import type { AiErrorKind } from "./errors";
import { inspectApiKey, KEY_ISSUE_FORM_MESSAGES } from "./key-check";
import { testAiConnection } from "./product-text";

export type ApiKeyActionResult = { ok: true; message: string } | { ok: false; message: string; accountAction?: boolean };

/** Résultat du bouton « Tester la clé » : ce qui ne va pas et quoi faire (contexte : Paramètres, pas fiche produit). */
const TEST_MESSAGES: Partial<Record<AiErrorKind, string>> = {
  not_configured: "Aucune clé à tester : collez votre clé API dans le champ.",
  key_unreadable: "La clé enregistrée ne peut plus être lue : collez-la de nouveau puis enregistrez-la.",
  malformed_key: "La clé enregistrée est mal recopiée : collez-la de nouveau puis enregistrez-la.",
  invalid_key: "Clé refusée par OpenAI : elle est fausse, supprimée ou désactivée. Créez-en une nouvelle sur platform.openai.com.",
  expired_key: "Cette clé a expiré. Créez-en une nouvelle sur platform.openai.com.",
  forbidden: "OpenAI refuse l'accès avec cette clé (droits de la clé insuffisants ou pays non pris en charge).",
  billing: "La clé est valide, mais le crédit du compte OpenAI est épuisé : rechargez-le sur platform.openai.com (Billing).",
  spend_limit: "La clé est valide, mais la limite de dépenses du compte OpenAI est atteinte (platform.openai.com › Limits).",
  model: "La clé est valide, mais le modèle IA utilisé par le site n'est pas accessible avec ce compte. Contactez votre prestataire.",
  rate_limit: "OpenAI est très sollicité : réessayez dans une minute.",
  unavailable: "OpenAI ne répond pas pour le moment : réessayez dans quelques minutes.",
  network: "Le site n'arrive pas à joindre OpenAI pour le moment : réessayez dans quelques minutes.",
};

/** Une clé ne dépasse jamais quelques centaines de caractères : au-delà, ce n'est pas une clé. */
const MAX_KEY_LENGTH = 500;

function readKey(formData: unknown): { ok: true; key: string } | { ok: false; message: string } {
  if (!(formData instanceof FormData)) return { ok: false, message: "Requête invalide." };
  const raw = String(formData.get("apiKey") ?? "");
  if (raw.length > MAX_KEY_LENGTH) return { ok: false, message: "Ce texte est trop long pour être une clé API." };
  const check = inspectApiKey(raw);
  return check.ok ? { ok: true, key: raw.trim() } : { ok: false, message: KEY_ISSUE_FORM_MESSAGES[check.issue] };
}

export async function saveAiApiKeyAction(formData: FormData): Promise<ApiKeyActionResult> {
  await requireAdmin();
  const input = readKey(formData);
  if (!input.ok) return input;
  if (!isEncryptionConfigured()) {
    console.error(`[IA] Enregistrement de la clé impossible : ${ENCRYPTION_ENV} absente ou trop courte dans le .env du serveur (openssl rand -base64 32).`);
    return { ok: false, message: "Enregistrement impossible : la configuration du serveur est incomplète. Contactez votre prestataire." };
  }
  await getStoreSettings(); // garantit l'existence de la ligne de paramètres
  await prisma.storeSettings.update({
    where: { id: 1 },
    data: { openaiApiKeyEncrypted: encryptSecret(input.key), openaiApiKeyLast4: input.key.slice(-4), openaiApiKeyUpdatedAt: new Date() },
  });
  console.info(`[IA] Clé API enregistrée depuis l'admin (sk-…${input.key.slice(-4)}).`);
  refresh();
  return { ok: true, message: `Clé enregistrée (••••${input.key.slice(-4)}). Utilisez « Tester la clé » pour vérifier qu'elle fonctionne.` };
}

export async function deleteAiApiKeyAction(): Promise<ApiKeyActionResult> {
  await requireAdmin();
  await prisma.storeSettings.updateMany({
    where: { id: 1 },
    data: { openaiApiKeyEncrypted: null, openaiApiKeyLast4: null, openaiApiKeyUpdatedAt: null },
  });
  console.info("[IA] Clé API de l'admin supprimée.");
  refresh();
  return { ok: true, message: "Clé supprimée." };
}

/**
 * Teste la clé SAISIE dans le champ (avant même de l'enregistrer) ; champ vide → teste la clé en service.
 * Petite requête de quelques jetons (coût négligeable) : vérifie la clé ET le crédit du compte.
 */
export async function testAiApiKeyAction(formData: FormData): Promise<ApiKeyActionResult> {
  await requireAdmin();
  if (!(formData instanceof FormData)) return { ok: false, message: "Requête invalide." };
  const typed = String(formData.get("apiKey") ?? "").trim();
  let key: string | undefined;
  if (typed) {
    const input = readKey(formData);
    if (!input.ok) return input;
    key = input.key;
  }
  const result = await testAiConnection(key);
  if (result.ok) {
    return { ok: true, message: typed ? "Clé valide : OpenAI répond correctement. Pensez à l'enregistrer." : "Clé valide : l'assistant IA fonctionne correctement." };
  }
  return { ok: false, message: TEST_MESSAGES[result.kind] ?? "Test impossible pour le moment : réessayez dans quelques minutes.", accountAction: result.accountAction };
}

/** Interrupteur « Assistant IA » (Paramètres) : prioritaire sur AI_ENABLED du .env, effet immédiat. */
export async function setAiEnabledAction(enabled: boolean): Promise<ApiKeyActionResult> {
  await requireAdmin();
  if (typeof enabled !== "boolean") return { ok: false, message: "Requête invalide." };
  await getStoreSettings(); // garantit l'existence de la ligne de paramètres
  await prisma.storeSettings.update({ where: { id: 1 }, data: { aiEnabled: enabled } });
  console.info(`[IA] Assistant ${enabled ? "activé" : "désactivé"} depuis l'admin.`);
  refresh();
  return {
    ok: true,
    message: enabled
      ? "Assistant IA activé : « Générer avec l'IA » est disponible sur la page Nouveau produit."
      : "Assistant IA désactivé : les produits se créent à la main.",
  };
}
