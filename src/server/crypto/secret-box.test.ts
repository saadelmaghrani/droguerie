import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, isEncryptionConfigured } from "./secret-box";

const SECRET = "un-secret-de-test-suffisamment-long-0123456789";
const KEY = "sk-proj-AbCdEf0123456789AbCdEf0123456789AbCdEf0123456789";

describe("secret-box", () => {
  it("chiffre puis déchiffre", () => {
    const stored = encryptSecret(KEY, SECRET);
    expect(stored.startsWith("v1:")).toBe(true);
    expect(stored).not.toContain(KEY);
    expect(stored).not.toContain(KEY.slice(-12));
    expect(decryptSecret(stored, SECRET)).toBe(KEY);
  });

  it("produit une valeur différente à chaque fois (IV aléatoire)", () => {
    expect(encryptSecret(KEY, SECRET)).not.toBe(encryptSecret(KEY, SECRET));
  });

  it("refuse un autre secret, une valeur modifiée ou mal formée (null, sans lever)", () => {
    const stored = encryptSecret(KEY, SECRET);
    expect(decryptSecret(stored, SECRET + "x")).toBeNull();
    const [v, iv, tag, data] = stored.split(":");
    const flipped = data!.slice(0, -2) + (data!.at(-2) === "A" ? "B" : "A") + data!.at(-1);
    expect(decryptSecret([v, iv, tag, flipped].join(":"), SECRET)).toBeNull();
    expect(decryptSecret("v1:abc", SECRET)).toBeNull();
    expect(decryptSecret("texte en clair", SECRET)).toBeNull();
    expect(decryptSecret(stored, "")).toBeNull();
  });

  it("exige un secret d'au moins 32 caractères", () => {
    expect(isEncryptionConfigured("court")).toBe(false);
    expect(isEncryptionConfigured("")).toBe(false);
    expect(isEncryptionConfigured(SECRET)).toBe(true);
    expect(() => encryptSecret(KEY, "court")).toThrow(/APP_ENCRYPTION_KEY/);
  });
});
