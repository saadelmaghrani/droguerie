// POST /api/search/image — recherche de produits à partir d'une PHOTO (multipart, champ « image »).
// Public (visiteurs du site) : donc strictement protégé — l'appel à l'IA est payant.
//   - IA désactivée / non configurée → 503 (le bouton caméra n'est alors pas affiché non plus) ;
//   - 5 Mo maximum (Content-Length exigé, vérifié AVANT de lire le corps) ; vrai format d'image vérifié ;
//   - 8 recherches par adresse IP et par 10 minutes ; plafond mensuel du site (budget.ts) ;
//   - la photo reste en mémoire : aucun fichier écrit sur le disque.
import { connection } from "next/server";
import { createRateWindow } from "@/lib/rate-window";
import { IMAGE_SEARCH_MAX_BYTES } from "@/lib/image-search";
import { AiError, classifyOpenAiError, logAiError } from "@/server/ai/errors";
import { isAiConfigured, isAiFeatureEnabled } from "@/server/ai/client";
import { extractImageKeywords } from "@/server/ai/image-search";
import { readReferenceImage } from "@/server/media/images";
import { searchByKeywords } from "@/server/catalogue/queries";

const tooManySearches = createRateWindow({ max: 8, windowMs: 10 * 60 * 1000 });
/** Enveloppe multipart (frontières, en-têtes de champ) en plus de l'image. */
const ENVELOPE_BYTES = 16 * 1024;

const fail = (status: number, message: string) => Response.json({ ok: false, message }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  await connection();

  if (!(await isAiFeatureEnabled()) || !(await isAiConfigured())) return fail(503, "La recherche par image n'est pas disponible pour le moment.");

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  if (tooManySearches(ip)) return fail(429, "Trop de recherches par image. Patientez quelques minutes ou utilisez la recherche par mots.");

  // Taille annoncée vérifiée AVANT de lire quoi que ce soit (un corps sans longueur est refusé : impossible à borner).
  const declared = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0) return fail(411, "Envoi invalide.");
  if (declared > IMAGE_SEARCH_MAX_BYTES + ENVELOPE_BYTES) return fail(413, "Image trop lourde (5 Mo maximum).");
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return fail(415, "Envoi invalide.");

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("image");
  } catch {
    return fail(400, "Envoi invalide.");
  }
  if (!(file instanceof File) || file.size === 0) return fail(400, "Aucune image reçue.");
  if (file.size > IMAGE_SEARCH_MAX_BYTES) return fail(413, "Image trop lourde (5 Mo maximum).");

  // Vrai format (JPEG / PNG / WebP lus par sharp, pas seulement le type annoncé), pixels, orientation : en mémoire.
  const image = await readReferenceImage(file);
  if (!image.ok) return fail(422, image.error);

  try {
    const { keywords } = await extractImageKeywords(image.webp);
    if (!keywords.length) return Response.json({ ok: true, keywords: [], products: [] }, { headers: { "Cache-Control": "no-store" } });
    const products = await searchByKeywords(keywords);
    return Response.json({ ok: true, keywords, products }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const aiError = error instanceof AiError ? error : classifyOpenAiError(error);
    logAiError("Recherche par image", aiError);
    // Visiteur : message neutre (jamais « clé API », crédit, etc. — réservés à l'administrateur, voir le journal).
    return fail(503, "La recherche par image est momentanément indisponible. Essayez la recherche par mots.");
  }
}
