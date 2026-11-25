// Chiffrement des secrets enregistrés en base (ex. clé API OpenAI saisie dans l'admin).
//
// Pourquoi : la base est copiée (sauvegardes, exports, accès d'un prestataire…). Chiffrée, la clé y est
// illisible ; seul le serveur, qui connaît APP_ENCRYPTION_KEY (dans son .env, jamais en base), peut la lire.
// Algorithme : AES-256-GCM (chiffrement + authentification : une valeur modifiée est détectée et refusée).
// Format stocké : « v1:<iv base64url>:<tag base64url>:<chiffré base64url> ».
import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const ENCRYPTION_ENV = "APP_ENCRYPTION_KEY";
const MIN_SECRET_LENGTH = 32;

/** Clé AES de 32 octets dérivée du secret du serveur, ou null si le secret est absent / trop court. */
function encryptionKey(secret = process.env[ENCRYPTION_ENV]): Buffer | null {
  const value = secret?.trim();
  if (!value || value.length < MIN_SECRET_LENGTH) return null;
  // Le secret est déjà aléatoire (openssl rand -base64 32) : SHA-256 suffit à le ramener à 32 octets.
  return createHash("sha256").update(value, "utf8").digest();
}

export function isEncryptionConfigured(secret?: string): boolean {
  return encryptionKey(secret) !== null;
}

export function encryptSecret(plain: string, secret?: string): string {
  const key = encryptionKey(secret);
  if (!key) throw new Error(`${ENCRYPTION_ENV} absente ou trop courte (${MIN_SECRET_LENGTH} caractères minimum).`);
  const iv = randomBytes(12); // jamais réutilisé : nouveau à chaque chiffrement
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(":");
}

/** Texte déchiffré, ou null si impossible (secret absent ou changé, valeur abîmée). Ne lève jamais. */
export function decryptSecret(stored: string, secret?: string): string | null {
  const key = encryptionKey(secret);
  const [version, iv, tag, data] = stored.split(":");
  if (!key || version !== "v1" || !iv || !tag || data === undefined) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
