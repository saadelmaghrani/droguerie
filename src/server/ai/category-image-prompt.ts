// Consigne de l'IMAGE DE CATÉGORIE (couverture des tuiles de l'accueil et de la page catégorie).
// Logique pure (pas de "server-only") : testée par category-image-prompt.test.ts.
//
// STYLE UNIQUE pour toutes les catégories (CATEGORY_IMAGE_STYLE, identique mot pour mot) : nature morte studio
// de quelques produits représentatifs, sur fond clair neutre, lumière douce, sans texte, logo ni emballage.
// Les tuiles du site gardent ainsi un rendu homogène, quelle que soit la catégorie.
// Photos de référence (produits de la catégorie, souvent prises en boutique) : elles servent à CHOISIR et à
// reconnaître les produits, jamais à copier le sol, les mains, les cartons ou les inscriptions.

/** Format paysage, recadré en 4:3 par les tuiles (le sujet est centré, avec des marges). */
export const CATEGORY_IMAGE_SIZE = "1536x1024" as const;
/** Photos de produits de la catégorie jointes à la demande (coût : ≈ 0,01 $ chacune). */
export const CATEGORY_IMAGE_MAX_REFERENCES = 3;
/** Noms de produits cités comme exemples (texte seul, coût négligeable). */
export const CATEGORY_IMAGE_MAX_EXAMPLES = 8;

export const CATEGORY_IMAGE_STYLE = `STYLE (identical for every category of the shop, so that all category covers look consistent):
- COMPOSITION: a clean, minimal still life of 3 to 5 representative products of this category, neatly arranged as a small group,
  slightly overlapping, centered, seen from a three-quarter front view slightly above eye level. Generous empty margins all around:
  the group fills about 60 % of the width and stays fully inside the frame (the image is later cropped to 4:3).
- PRODUCTS: bare products only, clean and new — no cardboard boxes, blisters, plastic bags, hang tags or leaflets, except for
  consumables whose container is the product itself (spray can, bottle, cartridge, tube, pot), shown with a plain unbranded label.
- BACKGROUND: seamless studio backdrop in a light neutral tone (off-white to very light warm grey), with a very soft gradient and a
  soft natural contact shadow under the products. No room, no workshop, no table edge, no props, no plants.
- LIGHT: soft diffused studio lighting, gentle shadows, true-to-life colours, crisp focus, photorealistic product photography.
- STRICT: absolutely no text, letters, numbers, logos, brand names, labels with writing, price tags or watermarks anywhere in the
  image. No people, no hands.`;

export const CATEGORY_REFERENCE_RULE = `REFERENCE PHOTOS: the input images are real photos of products sold in this category, often taken in the shop
(floor, hands, boxes, clutter). Use them ONLY to choose which products to show and what they look like (shape, material, colour).
Redraw them cleanly in the STYLE above: never copy the floor, table, hands, packaging, background or any printed text, logo or
brand name from these photos.`;

/** Texte saisi par l'admin (nom, description) ou issu de la base : une ligne, sans contrôles ni guillemets, borné. */
export function cleanPromptText(value: string | null | undefined, max: number): string {
  return (value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/["“”«»]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

export type CategoryImageInput = {
  name: string;
  description?: string | null;
  /** Noms de produits de la catégorie (publiés d'abord). */
  examples?: readonly string[];
  /** Nombre de photos de produits jointes. */
  referenceCount?: number;
};

/**
 * Consigne complète. Le nom, la description et les exemples sont des DONNÉES (entre guillemets, nettoyées) :
 * le modèle a pour consigne de ne jamais les écrire dans l'image.
 */
export function buildCategoryImagePrompt({ name, description, examples = [], referenceCount = 0 }: CategoryImageInput): string {
  const cleanName = cleanPromptText(name, 60);
  const cleanDescription = cleanPromptText(description, 300);
  const cleanExamples = [...new Set(examples.map((e) => cleanPromptText(e, 70)).filter(Boolean))].slice(0, CATEGORY_IMAGE_MAX_EXAMPLES);
  return [
    `Professional cover photo for the product category "${cleanName}" of a French hardware and household store (droguerie-quincaillerie).`,
    cleanDescription ? `Category description (information only): "${cleanDescription}".` : null,
    cleanExamples.length ? `Typical products sold in this category (information only): ${cleanExamples.map((e) => `"${e}"`).join(", ")}.` : null,
    "The category name, description and product names are information only: never write them in the image.",
    CATEGORY_IMAGE_STYLE,
    referenceCount > 0 ? CATEGORY_REFERENCE_RULE : null,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

/**
 * Message d'erreur IA adapté au formulaire de catégorie : les messages communs (errors.ts) proposent de « remplir la
 * fiche manuellement » (fiche produit) ; ici, la solution manuelle est de choisir une image soi-même.
 */
export function categoryAiMessage(message: string): string {
  return message
    .replace(/Vous pouvez remplir la fiche manuellement\./g, "Vous pouvez choisir une image manuellement.")
    .replace(/ou remplissez la fiche manuellement/g, "ou choisissez une image manuellement")
    .replace(/ou remplir la fiche manuellement/g, "ou choisir une image manuellement");
}
