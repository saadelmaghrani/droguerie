// Vitesse du texte IA : réflexion du modèle limitée (« low » par défaut, réglable), et nouvel essai SANS ce réglage
// si le modèle configuré le refuse (au lieu d'un échec). Client OpenAI simulé : aucun appel réel.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ requests: [] as Record<string, unknown>[], failFirstWith: null as null | Error }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("./client", async (importOriginal) => {
  const real = await importOriginal<typeof import("./client")>();
  return {
    ...real,
    aiModel: () => "modele-test",
    currentKeyHint: async () => null,
    openai: async () => ({
      responses: {
        create: async (request: Record<string, unknown>) => {
          calls.requests.push(request);
          if (calls.failFirstWith && calls.requests.length === 1) throw calls.failFirstWith;
          return {
            status: "completed",
            output_text: JSON.stringify({ name: "Éponge grattoir", description: "Éponge double face.", category_ref: "", new_category: "" }),
            usage: { input_tokens: 100, output_tokens: 20 },
          };
        },
      },
    }),
  };
});

import { aiReasoningEffort } from "./client";
import { generateProductText } from "./product-text";

const run = () => generateProductText([Buffer.from([1])], { name: "", description: "", brand: "", reference: "", categoryName: "", notes: "" });
const badRequest = (message: string, param: string | null = null) => Object.assign(new Error(message), { status: 400, param });

beforeEach(() => {
  calls.requests = [];
  calls.failFirstWith = null;
});
afterEach(() => vi.unstubAllEnvs());

describe("réflexion du modèle texte", () => {
  it("par défaut : effort « low » envoyé (≈ 2 fois plus rapide que le réglage du modèle)", async () => {
    expect(aiReasoningEffort()).toBe("low");
    await run();
    expect(calls.requests[0]).toMatchObject({ reasoning: { effort: "low" } });
  });

  it("OPENAI_REASONING_EFFORT : none / medium respectés ; « default » : paramètre non envoyé ; valeur inconnue → low", async () => {
    vi.stubEnv("OPENAI_REASONING_EFFORT", "none");
    expect(aiReasoningEffort()).toBe("none");
    vi.stubEnv("OPENAI_REASONING_EFFORT", " Medium ");
    expect(aiReasoningEffort()).toBe("medium");
    vi.stubEnv("OPENAI_REASONING_EFFORT", "minimal"); // refusé par le modèle actuel
    expect(aiReasoningEffort()).toBe("low");
    vi.stubEnv("OPENAI_REASONING_EFFORT", "default");
    await run();
    expect(calls.requests[0]).not.toHaveProperty("reasoning");
  });

  it("modèle qui refuse ce réglage (400 « reasoning ») : un 2e appel SANS réglage, le texte est produit", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    calls.failFirstWith = badRequest("Unsupported parameter: 'reasoning.effort' is not supported with this model.", "reasoning.effort");
    const result = await run();
    expect(result.suggestion.name).toBe("Éponge grattoir");
    expect(calls.requests).toHaveLength(2);
    expect(calls.requests[1]).not.toHaveProperty("reasoning");
    expect(warn).toHaveBeenCalledOnce();
  });

  it("autre erreur (clé, réseau, autre paramètre) : pas de nouvel essai, l'erreur remonte", async () => {
    calls.failFirstWith = badRequest("Invalid image", "input");
    await expect(run()).rejects.toThrow("Invalid image");
    expect(calls.requests).toHaveLength(1);
  });
});
