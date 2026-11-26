// Exécuté une fois au démarrage du serveur Next.js (npm run dev ou npm start).
// Journalise l'état de la clé OpenAI (jamais la clé elle-même) pour repérer tout de suite une clé
// absente, mal recopiée ou lue depuis un autre fichier que prévu — avant le premier clic « Générer ».
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Assistant désactivé (Paramètres, sinon AI_ENABLED) : rien à vérifier. Base injoignable au démarrage : repli .env.
  const { aiEnabledFromEnv, aiEnabledSetting } = await import("./server/ai/client");
  const enabled = (await aiEnabledSetting().catch(() => ({ enabled: aiEnabledFromEnv() }))).enabled;
  if (!enabled) return;
  const { describeKeyStatus, getApiKeyStatus } = await import("./server/ai/key-status");
  const status = await getApiKeyStatus();
  const line = describeKeyStatus(status);
  // Clé saisie dans l'admin (prioritaire sur le .env) : la base peut être injoignable au démarrage.
  const { resolveApiKey } = await import("./server/ai/client");
  const { ENCRYPTION_ENV, isEncryptionConfigured } = await import("./server/crypto/secret-box");
  const resolved = await resolveApiKey().catch(() => null);
  if (resolved?.source === "admin") {
    if (resolved.unreadable) console.warn(`[IA] Clé de l'admin INDÉCHIFFRABLE (${ENCRYPTION_ENV} absente ou changée) : à ressaisir dans Paramètres › Assistant IA.`);
    else console.info(`[IA] Clé enregistrée dans l'admin (sk-…${resolved.last4}) : utilisée en priorité, OPENAI_API_KEY du .env ignorée.`);
  } else if (status.check.ok && !status.source?.shadowed.length && !status.publicLeaks.length) console.info(line);
  else console.warn(line);
  if (!isEncryptionConfigured()) {
    console.warn(`[IA] ${ENCRYPTION_ENV} absente ou trop courte : le magasin ne pourra pas enregistrer sa clé dans Paramètres (générer : openssl rand -base64 32).`);
  }
}
