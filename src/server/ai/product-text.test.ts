// Vitesse du texte IA : réflexion du modèle limitée (« low » par défaut, réglable), et nouvel essai SANS ce réglage
// si le modèle configuré le refuse (au lieu d'un échec). Client OpenAI simulé : aucun appel réel.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ requests: [] as Record<string, unknown>[], failFirstWith: null as null | Error, extra: {} as Record<string, unknown> }));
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
            output_text: JSON.stringify({ name: "Éponge grattoir", description: "Éponge double face.", category_ref: "C1", new_category: "" }),
            usage: { input_tokens: 100, output_tokens: 20 },
            ...calls.extra,
          };
        },
      },
    }),
  };
});

import { aiReasoningEffort } from "./client";
import { generateProductText, learnedCategory, webSearchInfo } from "./product-text";
import { shouldForceWebSearch, stripWebCitations } from "./product-text-prompt";

const run = () => generateProductText([Buffer.from([1])], { name: "", description: "", brand: "", reference: "", categoryName: "", notes: "" });
const badRequest = (message: string, param: string | null = null) => Object.assign(new Error(message), { status: 400, param });

beforeEach(() => {
  calls.requests = [];
  calls.failFirstWith = null;
  calls.extra = {};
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

describe("garantie serveur : la dernière correction du magasin s'applique", () => {
  const cats = [
    { id: "id-quinc", name: "Quincaillerie", slug: "quincaillerie" },
    { id: "id-outil", name: "Outillage", slug: "outillage" },
  ];
  const corrections = [{ productName: "Éponge grattoir double face", categoryId: "id-outil", at: new Date() }];
  it("l'IA répond Quincaillerie, mais le magasin a corrigé ce produit en Outillage → Outillage (avec la mention)", async () => {
    const result = await generateProductText([Buffer.from([1])], { name: "", description: "", brand: "", reference: "", categoryName: "", notes: "" }, cats, corrections);
    expect(result.suggestion.category).toEqual({ kind: "existing", id: "id-outil", name: "Outillage", learnedFrom: "Éponge grattoir double face" });
    expect(String(calls.requests[0]!.input && JSON.stringify(calls.requests[0]!.input))).toContain("Corrections du magasin");
  });
  it("sans correction correspondante : la réponse de l'IA (C1 = Quincaillerie) est gardée", async () => {
    const result = await generateProductText([Buffer.from([1])], { name: "", description: "", brand: "", reference: "", categoryName: "", notes: "" }, cats, []);
    expect(result.suggestion.category).toEqual({ kind: "existing", id: "id-quinc", name: "Quincaillerie" });
  });
  it("nom saisi utilisé si le nom proposé ne ressemble à rien ; catégorie supprimée depuis → ignorée", () => {
    expect(learnedCategory("Article", "Éponge grattoir double face x10", corrections, cats)).toMatchObject({ id: "id-outil" });
    expect(learnedCategory("Éponge grattoir", "", [{ ...corrections[0]!, categoryId: "supprimée" }], cats)).toBeNull();
    expect(learnedCategory("Pinceau plat", "", corrections, cats)).toBeNull();
  });
});

describe("recherche web (aligner le nom et les caractéristiques sur les fiches réelles)", () => {
  const hints = { name: "", description: "", brand: "", reference: "", categoryName: "", notes: "" };
  it("par défaut : outil web_search (Maroc, contexte réduit), PERMIS (le modèle cherche si une marque / référence est lisible), sources demandées", async () => {
    await run();
    expect(calls.requests[0]).toMatchObject({
      tools: [{ type: "web_search", search_context_size: "low", user_location: { type: "approximate", country: "MA" } }],
      tool_choice: "auto",
      include: ["web_search_call.action.sources"],
    });
  });
  it("marque, référence saisie ou code produit dans les indications → recherche IMPOSÉE", async () => {
    await generateProductText([Buffer.from([1])], { ...hints, notes: "perceuse Bosch GSR 18V-55" });
    expect(calls.requests[0]).toMatchObject({ tool_choice: "required" });
    expect(shouldForceWebSearch({ brand: "Bosch", reference: "", notes: "" })).toBe(true);
    expect(shouldForceWebSearch({ brand: "", reference: "", notes: "agrafes 131/6" })).toBe(true);
    expect(shouldForceWebSearch({ brand: "", reference: "", notes: "dégrippant DA-60" })).toBe(true);
    expect(shouldForceWebSearch({ brand: "", reference: "", notes: "éponge pour la vaisselle, lot de 10" })).toBe(false);
  });
  it("OPENAI_WEB_SEARCH=off : aucun outil envoyé", async () => {
    vi.stubEnv("OPENAI_WEB_SEARCH", "off");
    await run();
    expect(calls.requests[0]).not.toHaveProperty("tools");
  });
  it("modèle qui refuse la recherche web (400 « tools ») : nouvel essai SANS, le texte est produit", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    calls.failFirstWith = Object.assign(new Error("Tool 'web_search' is not supported with this model."), { status: 400, param: "tools" });
    const result = await run();
    expect(result.suggestion.name).toBe("Éponge grattoir");
    expect(calls.requests[1]).not.toHaveProperty("tools");
    expect(calls.requests[1]).toMatchObject({ reasoning: { effort: "low" } }); // le reste est gardé
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/refuse la recherche web/));
  });
  it("sources consultées (https, sans doublon ni utm, 5 au plus) et nombre de recherches renvoyés ; jamais dans le texte", async () => {
    calls.extra = {
      output: [
        { type: "web_search_call", action: { sources: [{ url: "https://www.bosch-professional.com/ma/fr/gsr-18v-55?utm_source=x#top", title: "GSR 18V-55" }, { url: "http://insecure.example/x" }] } },
        { type: "message", content: [{ type: "output_text", annotations: [{ type: "url_citation", url: "https://www.bosch-professional.com/ma/fr/gsr-18v-55", title: "doublon" }, { type: "url_citation", url: "https://www.manomano.fr/p/123" }] }] },
      ],
    };
    const result = await run();
    expect(result.webSearches).toBe(1);
    expect(result.suggestion.sources).toEqual([
      { url: "https://www.bosch-professional.com/ma/fr/gsr-18v-55", title: "GSR 18V-55" },
      { url: "https://www.manomano.fr/p/123", title: "manomano.fr" },
    ]);
    expect(webSearchInfo([])).toEqual({ sources: [], searches: 0 });
  });
  it("liens, adresses et « (source : …) » retirés du nom et de la description", () => {
    expect(stripWebCitations("Perceuse visseuse 18 V ([bosch.com](https://www.bosch.com/x)). Couple 55 Nm (source : manomano.fr).")).toBe("Perceuse visseuse 18 V. Couple 55 Nm.");
    expect(stripWebCitations("Voir [la fiche](https://x.fr/a) ou https://y.fr/b et www.z.fr")).toBe("Voir la fiche ou et");
  });
});

