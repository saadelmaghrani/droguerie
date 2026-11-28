// Mode « présentation client » (première version, ~30 %) : DEMO_CLIENT_STAGE=1 (ou NEXT_PUBLIC_DEMO_CLIENT_STAGE=1).
// N'efface ni ne modifie AUCUNE donnée : masque seulement les fonctionnalités avancées (commande directe,
// page Commandes, Statistiques, outils IA, paramètres avancés) et bloque leurs pages / actions serveur.
// Lu CÔTÉ SERVEUR (les composants navigateur reçoivent la valeur en propriété).
// ⚠️ Après modification : redémarrer `npm run dev`, ou relancer `npm run build` puis `npm start` en production.
// Voir docs/demo-client.md.

function on(value: string | undefined): boolean {
  const v = value?.trim().toLowerCase();
  return v === "1" || v === "true";
}

export function isDemoClientStage(): boolean {
  return on(process.env.DEMO_CLIENT_STAGE) || on(process.env.NEXT_PUBLIC_DEMO_CLIENT_STAGE);
}

/** Pages admin masquées (menu) et bloquées (page introuvable) en mode présentation. */
export const DEMO_HIDDEN_ADMIN_PATHS = ["/admin/commandes", "/admin/statistiques"] as const;
