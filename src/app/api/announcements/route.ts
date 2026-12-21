// GET /api/announcements — messages actifs du bandeau d'annonce (public, lecture seule).
// Le site lui-même les lit directement côté serveur (même fonction) ; cette route sert aux usages externes.
// Cache léger : 60 s côté navigateur / CDN. Aucune donnée d'administration.
import { connection } from "next/server";
import { getPublicAnnouncements } from "@/server/catalogue/queries";

export async function GET() {
  await connection();
  try {
    return Response.json(await getPublicAnnouncements(), { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
  } catch (error) {
    console.error("[annonces] lecture impossible :", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
