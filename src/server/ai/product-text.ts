// Nom + description d'un produit par OpenAI (lecture de la photo). Utilisé par le brouillon IA
// du nouveau produit (draft-service.ts). RIEN n'est écrit sur un produit ici.
// + test de connexion et résumé de consommation (Paramètres).
import "server-only";

import { prisma } from "@/lib/prisma";
import { aiModel, aiReasoningEffort, createOpenAiClient, currentKeyHint, openai } from "./client";
import { keyHint as hintOf } from "./key-check";
import { correctionFor, type CategoryCorrectionEntry } from "./category-corrections";
import { ACCOUNT_ACTION_KINDS, AiError, classifyOpenAiError, logAiError } from "./errors";
import {
  buildProductTextPrompt,
  contentsSampleOf,
  PRODUCT_TEXT_INSTRUCTIONS,
  PRODUCT_TEXT_SCHEMA,
  parseProductTextOutput,
  resolveCategory,
  type CategoryOption,
  type ProductTextHints,
  type ProductTextSuggestion,
} from "./product-text-prompt";

/**
 * Appel OpenAI : photos (WebP ; la 1re = principale, les autres = références du même produit) + indices + liste des
 * catégories existantes avec exemples de produits → nom, description et catégorie vérifiés. Lève AiError en cas
 * d'échec. Ne crée RIEN en base (la catégorie nouvelle est créée à l'enregistrement).
 */
export async function generateProductText(
  photosWebp: readonly Buffer[],
  hints: ProductTextHints,
  categories: readonly CategoryOption[] = [],
  /** Corrections du magasin (de la plus récente à la plus ancienne) : citées dans la consigne et appliquées ensuite. */
  corrections: readonly CategoryCorrectionEntry[] = [],
): Promise<{ suggestion: ProductTextSuggestion; model: string; inputTokens: number; outputTokens: number }> {
  const model = aiModel();
  const client = await openai();
  const effort = aiReasoningEffort();
  const request = (withEffort: boolean) =>
    client.responses.create({
      model,
      // Réflexion limitée (« low ») : réponse ≈ 2 fois plus rapide, même qualité de rangement (voir aiReasoningEffort).
      ...(withEffort && effort ? { reasoning: { effort } } : {}),
      instructions: PRODUCT_TEXT_INSTRUCTIONS,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: buildProductTextPrompt(hints, photosWebp.length, categories, corrections) },
            ...photosWebp.map((photo) => ({
              type: "input_image" as const,
              image_url: `data:image/webp;base64,${photo.toString("base64")}`,
              detail: "auto" as const,
            })),
          ],
        },
      ],
      text: { format: { type: "json_schema", name: "fiche_produit", schema: PRODUCT_TEXT_SCHEMA, strict: true } },
      max_output_tokens: 2000,
      store: false, // OpenAI ne conserve pas la conversation
    });
  let response;
  try {
    response = await request(true);
  } catch (error) {
    // Modèle configuré (OPENAI_MODEL) qui ne connaît pas ce réglage : nouvel essai sans, plutôt qu'un échec.
    if (!effort || !isUnsupportedReasoning(error)) throw error;
    console.warn(`[IA] Le modèle ${model} refuse reasoning.effort=${effort} : appel refait sans ce réglage (OPENAI_REASONING_EFFORT=default pour ne plus l'envoyer).`);
    response = await request(false);
  }
  const output = response.status === "completed" ? parseProductTextOutput(response.output_text) : null;
  const suggestion: ProductTextSuggestion | null = output
    ? { name: output.name, description: output.description, category: learnedCategory(output.name, hints.name, corrections, categories) ?? resolveCategory(output, categories, output.name), contents: contentsSampleOf(output) }
    : null;
  if (!suggestion) {
    throw new AiError("bad_response", `status=${response.status} ${response.incomplete_details?.reason ?? ""} ${response.output_text.slice(0, 200)}`);
  }
  return { suggestion, model, inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 };
}

/**
 * Garantie serveur : produit nettement semblable à un produit CORRIGÉ par le magasin (nom proposé ou nom saisi) →
 * catégorie de la correction la plus récente, quelle que soit la réponse de l'IA. Catégorie disparue → ignorée.
 */
export function learnedCategory(
  proposedName: string,
  typedName: string,
  corrections: readonly CategoryCorrectionEntry[],
  categories: readonly CategoryOption[],
): ProductTextSuggestion["category"] | null {
  const match = correctionFor(proposedName, corrections) ?? (typedName.trim() ? correctionFor(typedName, corrections) : null);
  const category = match && categories.find((c) => c.id === match.categoryId);
  return category ? { kind: "existing", id: category.id, name: category.name, learnedFrom: match!.productName } : null;
}

/** Requête refusée (400) à cause du paramètre de réflexion (modèle sans « reasoning », ou valeur non prise en charge). */
function isUnsupportedReasoning(error: unknown): boolean {
  const e = error as { status?: number; message?: string; param?: string | null } | null;
  return e?.status === 400 && (/reasoning/i.test(e.param ?? "") || /reasoning/i.test(e.message ?? ""));
}

/**
 * Appel minimal pour vérifier la clé ET le crédit (une requête de quelques jetons, coût négligeable).
 * `apiKey` : clé précise à tester (saisie dans l'admin, pas encore enregistrée) ; sinon la clé en service.
 */
export async function testAiConnection(apiKey?: string): Promise<
  { ok: true } | { ok: false; kind: AiError["kind"]; message: string; accountAction: boolean }
> {
  const model = aiModel();
  const keyHint = apiKey ? hintOf(apiKey) : await currentKeyHint();
  try {
    const client = apiKey ? createOpenAiClient(apiKey) : await openai();
    await client.responses.create({ model, input: "Réponds OK.", max_output_tokens: 16, store: false });
    console.info(`[IA] Test de connexion réussi (modèle ${model}, clé ${keyHint})`);
    return { ok: true };
  } catch (error) {
    const aiError = classifyOpenAiError(error);
    logAiError("Test de connexion", aiError, keyHint);
    return { ok: false, kind: aiError.kind, message: aiError.message, accountAction: ACCOUNT_ACTION_KINDS.includes(aiError.kind) };
  }
}

export type AiUsageSummary = {
  configured: boolean;
  model: string;
  monthCostUsd: number;
  monthCount: number;
  /** Dernier échec nécessitant une action, s'il est plus récent que la dernière réussite. */
  /** keyHint : indice « sk-…abcd » de la clé utilisée lors de l'échec (erreurs de clé uniquement). */
  lastAccountError: { kind: AiError["kind"]; at: Date; keyHint: string | null } | null;
};

export async function getAiUsageSummary(configured: boolean): Promise<AiUsageSummary> {
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [month, lastSuccess, lastFailure] = await Promise.all([
    prisma.aiGeneration.aggregate({
      where: { createdAt: { gte: monthStart }, status: { not: "FAILED" }, provider: "openai" },
      _sum: { estimatedCostUsd: true },
      _count: true,
    }),
    prisma.aiGeneration.findFirst({
      where: { status: { not: "FAILED" }, provider: "openai" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    // Dernier échec dû au COMPTE (crédit, clé…) : une panne réseau passagère ne doit pas le masquer.
    prisma.aiGeneration.findFirst({
      where: { status: "FAILED", OR: ACCOUNT_ACTION_KINDS.map((kind) => ({ errorMessage: { startsWith: `${kind}:` } })) },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, errorMessage: true },
    }),
  ]);
  const failedKind = lastFailure?.errorMessage?.split(":")[0] as AiError["kind"] | undefined;
  const accountError =
    lastFailure && failedKind && ACCOUNT_ACTION_KINDS.includes(failedKind) && (!lastSuccess || lastFailure.createdAt > lastSuccess.createdAt)
      ? { kind: failedKind, at: lastFailure.createdAt, keyHint: /^\w+: \[clé ([^\]]+)\]/.exec(lastFailure.errorMessage ?? "")?.[1] ?? null }
      : null;
  return {
    configured,
    model: aiModel(),
    monthCostUsd: Number(month._sum.estimatedCostUsd ?? 0),
    monthCount: month._count,
    lastAccountError: accountError,
  };
}
