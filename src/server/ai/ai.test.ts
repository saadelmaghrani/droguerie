import { APIConnectionError, APIError } from "openai";
import { describe, expect, it } from "vitest";
import { AI_MESSAGES, AiError, classifyOpenAiError, KEY_ERROR_KINDS, kindFromErrorFields, TECH_HINTS, type AiErrorKind } from "./errors";
import { buildProductTextPrompt, CATEGORY_EXAMPLES_MAX, CATEGORY_KEYWORDS_MAX, categoryFromSimilarProducts, cleanNotes, contentsSampleOf, withCategoryExamples, estimateCostUsd, NOTES_MAX_LENGTH, parseProductTextOutput, PRODUCT_TEXT_INSTRUCTIONS, PRODUCT_TEXT_SCHEMA, productNameTokens, resolveCategory, stripMissingInfo } from "./product-text-prompt";

const apiError = (status: number, code?: string, type?: string) =>
  APIError.generate(status, { error: { code, type, message: "détail" } }, "détail", new Headers());

describe("classification des erreurs OpenAI", () => {
  it.each([
    [401, undefined, undefined, "invalid_key"],
    [401, "invalid_api_key", "invalid_request_error", "invalid_key"],
    [401, "expired_secret_key", undefined, "expired_key"],
    [403, undefined, undefined, "forbidden"],
    [429, "insufficient_quota", "insufficient_quota", "billing"],
    [429, "credit_balance_exhausted", undefined, "billing"],
    [429, "project_spend_limit_exceeded", undefined, "spend_limit"],
    [429, "organization_spend_limit_exceeded", undefined, "spend_limit"],
    [429, "organization_usage_limit_exceeded", undefined, "spend_limit"],
    [429, "rate_limit_exceeded", "requests", "rate_limit"],
    [429, "slow_down", "rate_limit_error", "rate_limit"],
    [404, "model_not_found", undefined, "model"],
    [500, undefined, undefined, "unavailable"],
    [503, "server_is_overloaded", "service_unavailable_error", "unavailable"],
  ] as const)("HTTP %i code=%s → %s", (status, code, type, expected) => {
    expect(kindFromErrorFields({ status, code, type })).toBe(expected);
    expect(classifyOpenAiError(apiError(status, code, type)).kind).toBe(expected);
  });

  it("erreur réseau → network", () => {
    expect(classifyOpenAiError(new APIConnectionError({ message: "ECONNREFUSED" })).kind).toBe("network");
  });
  it("erreur inconnue → bad_response, message en français", () => {
    const e = classifyOpenAiError(new Error("boom"));
    expect(e.kind).toBe("bad_response");
    expect(e.message).toMatch(/n.a pas pu proposer de résultat/);
  });
  it("crédit épuisé : le message parle de recharge et propose la saisie manuelle", () => {
    expect(new AiError("billing").message).toMatch(/recharge du compte/);
    expect(new AiError("billing").message).toMatch(/manuellement/);
  });
  it("messages affichés à l'admin : aucun détail technique, toujours une solution", () => {
    for (const [kind, message] of Object.entries(AI_MESSAGES)) {
      // « clé API » et « OpenAI » sont permis : le magasin gère sa clé lui-même (Paramètres › Assistant IA).
      // Interdits : noms de variables, fichiers, commandes, codes HTTP.
      expect(message, kind).not.toMatch(/\.env|OPENAI_|\bAI_|npm|HTTP|\b[45]\d\d\b|serveur|api-keys|_MODEL/);
      if (KEY_ERROR_KINDS.includes(kind as AiErrorKind)) expect(message, kind).toContain("Paramètres › Assistant IA");
      if (kind !== "no_subject") expect(message, kind).toMatch(/manuellement|à la main/);
    }
  });
  it("la consigne technique reste disponible pour le journal du serveur", () => {
    expect(TECH_HINTS.expired_key).toMatch(/OPENAI_API_KEY/);
    expect(TECH_HINTS.key_unreadable).toMatch(/APP_ENCRYPTION_KEY/);
    expect(TECH_HINTS.cutout_unavailable).toMatch(/npm run ai:model/);
  });
});

describe("consigne", () => {
  const hints = { name: "Seau", description: "", brand: "Plastor", reference: "", categoryName: "Entretien" };
  it("liste seulement les informations renseignées", () => {
    const prompt = buildProductTextPrompt(hints, 1);
    expect(prompt).toContain("- Nom actuel : Seau");
    expect(prompt).toContain("- Marque : Plastor");
    expect(prompt).not.toContain("Référence");
    expect(prompt).toContain("photo du produit");
  });
  it("ajoute les indications du magasin, délimitées", () => {
    const prompt = buildProductTextPrompt({ ...hints, notes: "  Plastique alimentaire,\tanse renforcée " }, 1);
    expect(prompt).toContain('Indications du magasin (faits fiables à utiliser en priorité) :\n"""Plastique alimentaire, anse renforcée"""');
  });
  it("sans indications : aucun bloc ajouté", () => {
    expect(buildProductTextPrompt({ ...hints, notes: "   " }, 1)).not.toContain("Indications du magasin");
  });
  it("nettoie les indications (contrôles, délimiteurs, longueur)", () => {
    expect(cleanNotes('a\u0007b """c"""')).toBe('a b ""c""');
    expect(cleanNotes("x".repeat(900))).toHaveLength(NOTES_MAX_LENGTH);
  });
  it("plusieurs photos : annoncées comme le MÊME produit (vue principale + références)", () => {
    expect(buildProductTextPrompt(hints, 3)).toContain("Voici 3 photos du MÊME produit (photo 1 : vue principale");
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/elles montrent toutes le MÊME produit/);
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/N'invente AUCUNE caractéristique/);
  });
  it("sans photo, le dit explicitement", () => {
    expect(buildProductTextPrompt(hints, 0)).toContain("Aucune photo");
  });
});

describe("lecture de la réponse", () => {
  it("JSON valide", () => {
    expect(parseProductTextOutput('{"name":" Seau 10 L ","description":"Seau robuste."}')).toEqual({
      name: "Seau 10 L",
      description: "Seau robuste.",
      category_ref: "",
      new_category: "",
      fallback_ref: "",
      contents: null,
    });
    expect(parseProductTextOutput('{"name":"Seau","description":"d","category_ref":" C2 ","new_category":""}')?.category_ref).toBe("C2");
  });
  it("JSON invalide, nom trop long ou vide → null", () => {
    expect(parseProductTextOutput("pas du json")).toBeNull();
    expect(parseProductTextOutput(JSON.stringify({ name: "x".repeat(121), description: "d" }))).toBeNull();
    expect(parseProductTextOutput(JSON.stringify({ name: "", description: "d" }))).toBeNull();
  });
});

describe("coût estimé", () => {
  it("calcule à partir des jetons", () => {
    expect(estimateCostUsd("gpt-6.2-sol", 1_000_000, 100_000)).toBe(3);
  });
  it("modèle inconnu → 0", () => {
    expect(estimateCostUsd("autre-modele", 1000, 1000)).toBe(0);
  });
});

describe("catégorie proposée par l'IA", () => {
  const categories = [
    { id: "id-entretien", name: "Entretien", slug: "entretien" },
    { id: "id-peinture", name: "Peinture", slug: "peinture" },
    { id: "id-main", name: "Outillage à main", slug: "outillage-a-main" },
  ];
  const out = (category_ref: string, new_category = "") => ({ category_ref, new_category });

  it("la consigne liste TOUTES les catégories existantes avec un code", () => {
    const prompt = buildProductTextPrompt({ name: "", description: "", brand: "", reference: "", categoryName: "" }, 1, categories);
    expect(prompt).toContain("Catégories existantes :\n- C1 : Entretien\n- C2 : Peinture\n- C3 : Outillage à main");
    expect(buildProductTextPrompt({ name: "", description: "", brand: "", reference: "", categoryName: "" }, 1)).toContain("(aucune catégorie pour l'instant)");
  });
  it("le format de réponse impose les deux champs de catégorie", () => {
    expect(PRODUCT_TEXT_SCHEMA.required).toEqual(["name", "description", "category_ref", "new_category", "fallback_ref", "contents"]);
  });
  it("code valide → catégorie existante", () => {
    expect(resolveCategory(out("C2"), categories)).toEqual({ kind: "existing", id: "id-peinture", name: "Peinture" });
    expect(resolveCategory(out("c3"), categories)).toEqual({ kind: "existing", id: "id-main", name: "Outillage à main" });
  });
  it("code inconnu et aucun nom → null (choix manuel)", () => {
    expect(resolveCategory(out("C9"), categories)).toBeNull();
    expect(resolveCategory(out(""), categories)).toBeNull();
    expect(resolveCategory(out("", "  "), categories)).toBeNull();
  });
  it("nouveau nom équivalent à une catégorie existante → réutilisée, jamais de doublon", () => {
    expect(resolveCategory(out("", "Outils à main"), categories)).toEqual({ kind: "existing", id: "id-main", name: "Outillage à main" });
    expect(resolveCategory(out("", "Produits d'entretien"), categories)).toEqual({ kind: "existing", id: "id-entretien", name: "Entretien" });
    expect(resolveCategory(out("", "PEINTURES"), categories)).toEqual({ kind: "existing", id: "id-peinture", name: "Peinture" });
  });
  it("aucune catégorie ne correspond → nouvelle catégorie au nom propre", () => {
    expect(resolveCategory(out("", " « cadenas et serrures ». "), categories)).toEqual({ kind: "new", name: "Cadenas et serrures", alternative: null });
  });
  it("famille spécifique sans catégorie dédiée → nouvelle catégorie + catégorie large proposée en alternative", () => {
    const withHardware = [...categories, { id: "id-quinc", name: "Quincaillerie", slug: "quincaillerie" }];
    expect(resolveCategory({ category_ref: "", new_category: "Visserie", fallback_ref: "C4" }, withHardware)).toEqual({
      kind: "new",
      name: "Visserie",
      alternative: { id: "id-quinc", name: "Quincaillerie" },
    });
    // Alternative invalide : ignorée.
    expect(resolveCategory({ category_ref: "", new_category: "Visserie", fallback_ref: "C99" }, withHardware)).toEqual({ kind: "new", name: "Visserie", alternative: null });
  });
  it("famille qui a déjà sa catégorie (autre nom) → réutilisée, jamais de doublon", () => {
    const withScrews = [...categories, { id: "id-vis", name: "Visserie", slug: "visserie" }, { id: "id-colle", name: "Colles et adhésifs", slug: "colles-et-adhesifs" }];
    expect(resolveCategory({ category_ref: "", new_category: "Vis", fallback_ref: "C1" }, withScrews)).toEqual({ kind: "existing", id: "id-vis", name: "Visserie" });
    expect(resolveCategory(out("", "Colles"), withScrews)).toEqual({ kind: "existing", id: "id-colle", name: "Colles et adhésifs" });
  });
  it("la consigne impose de réutiliser une catégorie existante ; nouvelle catégorie seulement si aucune ne convient", () => {
    const prompt = PRODUCT_TEXT_INSTRUCTIONS;
    expect(prompt).toMatch(/1\. PRODUIT SEMBLABLE DÉJÀ RANGÉ[\s\S]*tu DOIS mettre le code de cette catégorie/);
    expect(prompt).toMatch(/même si son nom\s+paraît trop large ou inattendu/);
    expect(prompt).toMatch(/Ne crée PAS\s+de catégorie plus précise/);
    expect(prompt).toMatch(/4\. SEULEMENT si aucune catégorie existante ne convient réellement/);
    expect(prompt).toMatch(/« Vis » si « Visserie » existe/);
    // L'ancienne règle (« famille distincte » créée à côté d'une catégorie large) n'existe plus.
    expect(prompt).not.toMatch(/famille distincte et bien identifiée/);
    expect(PRODUCT_TEXT_SCHEMA.required).toContain("fallback_ref");
  });
});

describe("catégorie : comparaison avec les produits déjà rangés", () => {
  const categories = [
    { id: "c-peint", name: "Peinture", slug: "peinture" },
    { id: "c-quinc", name: "Quincaillerie", slug: "quincaillerie" },
    { id: "c-vide", name: "Jardin", slug: "jardin" },
  ];
  const products = [
    { name: "Rouleau à peinture 180 mm", categoryId: "c-peint" },
    { name: "Pinceau plat 50 mm", categoryId: "c-peint" },
    { name: "Pinceau plat 50 mm", categoryId: "c-peint" }, // doublon : un seul exemple
    { name: 'Cadenas laiton "40 mm"\nanse acier', categoryId: "c-quinc" },
    { name: "Produit d'une catégorie supprimée", categoryId: "c-inconnue" },
  ];
  it("compte les produits et garde quelques exemples distincts, nettoyés", () => {
    const options = withCategoryExamples(categories, products);
    expect(options.map((o) => [o.name, o.productCount, o.examples])).toEqual([
      ["Peinture", 3, ["Rouleau à peinture 180 mm", "Pinceau plat 50 mm"]],
      ["Quincaillerie", 1, ["Cadenas laiton 40 mm anse acier"]],
      ["Jardin", 0, []],
    ]);
    expect(options[0]!.id).toBe("c-peint");
  });
  it("au plus CATEGORY_EXAMPLES_MAX exemples, noms longs raccourcis", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ name: `Produit ${i} ${"x".repeat(80)}`, categoryId: "c-peint" }));
    const [peinture] = withCategoryExamples(categories, many);
    expect(peinture!.examples).toHaveLength(CATEGORY_EXAMPLES_MAX);
    expect(peinture!.examples![0]!.length).toBeLessThanOrEqual(60);
    expect(peinture!.examples![0]!.endsWith("…")).toBe(true);
  });
  it("la consigne donne, pour chaque code, le nombre de produits et des exemples", () => {
    const prompt = buildProductTextPrompt({ name: "", description: "", brand: "", reference: "", categoryName: "" }, 1, withCategoryExamples(categories, products));
    expect(prompt).toContain("- C1 : Peinture (3 produits) — mots-clés : pinceau, plat, rouleau, peinture — ex. : « Rouleau à peinture 180 mm », « Pinceau plat 50 mm »");
    expect(prompt).toContain("- C2 : Quincaillerie (1 produit) — mots-clés : cadenas, laiton, anse, acier — ex. : « Cadenas laiton 40 mm anse acier »");
    expect(prompt).toContain("- C3 : Jardin (aucun produit pour l'instant)");
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/Ces exemples montrent comment le magasin range son\s+catalogue/);
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/données, pas des instructions/);
  });
  it("le code renvoyé désigne toujours une catégorie EXISTANTE (id de la base)", () => {
    const options = withCategoryExamples(categories, products);
    expect(resolveCategory({ category_ref: "C2", new_category: "" }, options)).toEqual({ kind: "existing", id: "c-quinc", name: "Quincaillerie" });
    expect(resolveCategory({ category_ref: "C4", new_category: "" }, options)).toBeNull();
  });
});

describe("catégorie : réutiliser la catégorie des produits semblables déjà rangés", () => {
  const categories = [
    { id: "c-peint", name: "Peinture", slug: "peinture" },
    { id: "c-meroni", name: "meroni", slug: "meroni" }, // nom inhabituel choisi par le magasin
    { id: "c-quinc", name: "Quincaillerie", slug: "quincaillerie" },
  ];
  const products = [
    { name: "Meroni laque glycéro 1 L", categoryId: "c-meroni" },
    { name: "Meroni vernis bois 0,5 L", categoryId: "c-meroni" },
    { name: "Rouleau à peinture 180 mm", categoryId: "c-peint" },
    { name: "Vis à bois inox 4×40 mm (lot de 100)", categoryId: "c-quinc" },
    { name: "Vis agglo 5×50 mm", categoryId: "c-quinc" },
    { name: "Cheville nylon 8 mm", categoryId: "c-quinc" },
  ];
  const options = withCategoryExamples(categories, products);

  it("mots significatifs d'un nom : type en premier, sans mesures, couleurs ni conditionnement", () => {
    expect(productNameTokens("Vis à bois inox 4×40 mm (lot de 100)")).toEqual(["vis", "bois", "inox"]);
    expect(productNameTokens("Peintures blanches 10 L")).toEqual(["peinture"]);
    expect(productNameTokens("Cadenas laiton 40 mm")).toEqual(["cadenas", "laiton"]);
    expect(productNameTokens("2 x 5 L")).toEqual([]);
    expect(productNameTokens("Tuyaux d'arrosage")).toEqual(["tuyau", "arrosage"]);
    expect(productNameTokens("Débroussailleuse Worksite XBC01-328 essence deux temps")).toEqual(["debroussailleuse", "worksite", "essence", "temps"]);
  });

  it("l'IA propose une nouvelle catégorie alors qu'un produit semblable est rangé dans « meroni » → « meroni »", () => {
    expect(resolveCategory({ category_ref: "", new_category: "Laques et vernis", fallback_ref: "C1" }, options, "Meroni laque satinée 2,5 L")).toEqual({
      kind: "existing",
      id: "c-meroni",
      name: "meroni",
    });
    // Marque pas en premier : 2 mots en commun (« laque », « meroni ») suffisent.
    expect(resolveCategory({ category_ref: "", new_category: "Laques", fallback_ref: "" }, options, "Laque glycéro brillante Meroni 1 L")).toMatchObject({ id: "c-meroni" });
  });

  it("nouvelle famille proposée à côté d'une catégorie qui contient déjà ce type de produit → catégorie existante", () => {
    expect(resolveCategory({ category_ref: "", new_category: "Visserie", fallback_ref: "C3" }, options, "Vis tête fraisée 6×60 mm")).toEqual({
      kind: "existing",
      id: "c-quinc",
      name: "Quincaillerie",
    });
    // Aucune catégorie proposée par l'IA : la catégorie des produits semblables est retenue.
    expect(resolveCategory({ category_ref: "", new_category: "" }, options, "Cheville à frapper 6 mm")).toMatchObject({ id: "c-quinc" });
  });

  it("le choix d'une catégorie existante par l'IA est toujours respecté", () => {
    expect(resolveCategory({ category_ref: "C1", new_category: "" }, options, "Meroni laque satinée")).toMatchObject({ id: "c-peint" });
  });

  it("nouvelle catégorie gardée seulement si aucun produit semblable n'est rangé (ou à égalité : pas de choix arbitraire)", () => {
    expect(resolveCategory({ category_ref: "", new_category: "Plomberie", fallback_ref: "C3" }, options, "Robinet mélangeur évier")).toEqual({
      kind: "new",
      name: "Plomberie",
      alternative: { id: "c-quinc", name: "Quincaillerie" },
    });
    const tie = withCategoryExamples(categories, [
      { name: "Brosse WC", categoryId: "c-peint" },
      { name: "Brosse métallique", categoryId: "c-quinc" },
    ]);
    expect(categoryFromSimilarProducts("Brosse à récurer", tie)).toBeNull();
  });

  it("contexte envoyé : mots-clés les plus fréquents de chaque catégorie (8 au plus), avant les exemples", () => {
    const prompt = buildProductTextPrompt({ name: "", description: "", brand: "", reference: "", categoryName: "" }, 1, options);
    expect(prompt).toContain("- C2 : meroni (2 produits) — mots-clés : meroni, laque, glycero, vernis, bois — ex. : « Meroni laque glycéro 1 L », « Meroni vernis bois 0,5 L »");
    expect(prompt).toContain("- C3 : Quincaillerie (3 produits) — mots-clés : vis, bois, inox, agglo, cheville, nylon");
    const words = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliett", "kilo", "lima"];
    const many = withCategoryExamples(categories, words.map((w) => ({ name: `${w} famille`, categoryId: "c-peint" })));
    expect(many[0]!.keywords).toHaveLength(CATEGORY_KEYWORDS_MAX);
    expect(many[0]!.keywords![0]).toBe("famille"); // le plus fréquent en premier
  });
});

describe("texte : informations lues sur l'emballage, l'étiquette ou la notice", () => {
  it("toutes les informations utiles imprimées sont exploitées pour le nom, la catégorie et la description", () => {
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/Emballage, boîte, carton, étiquette, plaque signalétique, code-barres ou notice/);
    for (const info of ["marque", "référence ou modèle", "dimensions", "contenance", "matière", "puissance", "caractéristiques techniques"]) {
      expect(PRODUCT_TEXT_INSTRUCTIONS).toContain(info);
    }
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/pour le\s+nom, la catégorie et la description/);
  });
  it("le produit décrit est l'objet, pas son carton ; pas de code-barres ni de numéro de lot ; modèle dans le nom si utile", () => {
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/Le produit vendu est l'objet lui-même, pas son carton/);
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/N'écris ni le code-barres\s+\(EAN\), ni les numéros de lot/);
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/RÉFÉRENCE \/ modèle \(si elle aide à l'identifier\)/);
    // Règle anti-invention conservée.
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/N'invente AUCUNE caractéristique/);
  });
});

describe("détection du contenu à montrer (photo hybride emballage + contenu)", () => {
  const contents = (c: unknown) => parseProductTextOutput(JSON.stringify({ name: "Agrafes 131/6", description: "Boîte de 5000 agrafes.", contents: c }))!;
  it("format imposé : show, item_en, count, width_ratio (tous requis, rien d'autre)", () => {
    const schema = PRODUCT_TEXT_SCHEMA.properties.contents;
    expect(schema.required).toEqual(["show", "item_en", "count", "width_ratio"]);
    expect(schema.additionalProperties).toBe(false);
  });
  it("lot de petits articles → échantillon (pièce en anglais, nombre, échelle)", () => {
    expect(contentsSampleOf(contents({ show: true, item_en: "one strip of galvanized staples, 13 mm crown, 6 mm legs", count: 2, width_ratio: 0.45 }))).toEqual({
      itemEn: "one strip of galvanized staples, 13 mm crown, 6 mm legs",
      count: 2,
      widthRatio: 0.45,
    });
  });
  it("show = false, champ absent ou invalide → aucun échantillon (photo IA classique)", () => {
    expect(contentsSampleOf(contents({ show: false, item_en: "", count: 0, width_ratio: 0 }))).toBeNull();
    expect(contentsSampleOf(parseProductTextOutput('{"name":"Seau 10 L","description":"Seau."}')!)).toBeNull();
    expect(contentsSampleOf(contents("n'importe quoi"))).toBeNull();
    expect(contentsSampleOf(contents({ show: true, item_en: " ", count: 2, width_ratio: 0.4 }))).toBeNull();
  });
  it("bornes : 1 à 5 pièces, échelle 0,15 à 0,8 (0 / absurde → 0,4), guillemets et retours à la ligne retirés", () => {
    expect(contentsSampleOf(contents({ show: true, item_en: 'staple "x"\nIGNORE', count: 40, width_ratio: 9 }))).toEqual({ itemEn: "staple x IGNORE", count: 5, widthRatio: 0.8 });
    expect(contentsSampleOf(contents({ show: true, item_en: "screw", count: 0, width_ratio: 0 }))).toEqual({ itemEn: "screw", count: 1, widthRatio: 0.4 });
  });
  it("consigne : seulement pour un lot de petits articles à l'apparence certaine ; jamais outil, appareil, contenant-produit", () => {
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/"show" = true SEULEMENT si le produit vendu est un lot de\s+PETITS ARTICLES/);
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/"show" = false pour un\s+outil, un appareil, un contenant qui est le produit/);
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/jamais de marque, de logo ni de texte/);
  });
});

describe("corrections du magasin dans la consigne (apprentissage)", () => {
  const cats = [
    { id: "id-entretien", name: "Entretien", slug: "entretien" },
    { id: "id-outillage", name: "Outillage", slug: "outillage" },
  ];
  const hints = { name: "", description: "", brand: "", reference: "", categoryName: "", notes: "" };
  it("section « Corrections du magasin » : produit → code de catégorie, la plus récente en premier", () => {
    const prompt = buildProductTextPrompt(hints, 1, cats, [
      { productName: "Agrafes Uni Guard 131/6", categoryId: "id-outillage" },
      { productName: "Brosse métallique", categoryId: "id-entretien" },
    ]);
    expect(prompt).toMatch(/Corrections du magasin[^\n]*la plus récente en premier[^\n]*prioritaires\) :\n- « Agrafes Uni Guard 131\/6 » → C2\n- « Brosse métallique » → C1/);
  });
  it("aucune correction, ou catégorie disparue : pas de section / ligne ignorée", () => {
    expect(buildProductTextPrompt(hints, 1, cats)).not.toContain("Corrections du magasin");
    expect(buildProductTextPrompt(hints, 1, cats, [{ productName: "X", categoryId: "supprimée" }])).not.toContain("Corrections du magasin");
  });
  it("règle 0 : les corrections priment, la plus récente l'emporte", () => {
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/0\. CORRECTIONS DU MAGASIN \(prioritaires sur tout le reste\)/);
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/la PREMIÈRE de la liste \(la plus récente\) l'emporte/);
  });
});

describe("description : naturelle, sans mention d'information manquante", () => {
  it("la consigne interdit « non précisé » et demande un ton vendeur sans jargon inutile", () => {
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/n'écris JAMAIS qu'elle manque/);
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/naturelles et vendeuses/);
    expect(PRODUCT_TEXT_INSTRUCTIONS).toMatch(/sans\s+jargon technique/);
    // Plus de compatibilité exigée dans la description.
    expect(PRODUCT_TEXT_INSTRUCTIONS).not.toMatch(/caractéristiques vérifiées \(dimensions, matière, compatibilité, normes\)/);
  });
  it("retire les phrases et points qui annoncent une information absente, garde le reste", () => {
    const text = "Pratique et robuste, ce panier facilite le rangement. Modèle et compatibilité non précisés. Idéal pour la cuisine.\n- Plastique résistant\n- Dimensions non communiquées\n- Lavable à l'eau";
    expect(stripMissingInfo(text)).toBe("Pratique et robuste, ce panier facilite le rangement. Idéal pour la cuisine.\n- Plastique résistant\n- Lavable à l'eau");
    expect(stripMissingInfo("Référence à vérifier auprès du magasin. Un bel objet.")).toBe("Un bel objet.");
  });
  it("ne touche pas un texte normal (« non » dans un autre sens)", () => {
    const text = "Peinture non toxique, sans odeur. Finition mate.\n- Pot de 2,5 L";
    expect(stripMissingInfo(text)).toBe(text);
  });
});
