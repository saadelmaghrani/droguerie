import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Production (Docker) : dossier .next/standalone autonome (serveur minimal + seuls les fichiers nécessaires).
  // Sans effet sur `npm run dev`. Voir Dockerfile et docs/deployment.md.
  output: "standalone",
  // Version déployée (hash Git, passé au build Docker) : après une mise à jour, un onglet resté ouvert sur
  // l'ancienne version recharge la page au lieu d'échouer (« version skew »). Vide en local.
  deploymentId: process.env.DEPLOYMENT_VERSION || undefined,
  // Les dossiers de données (photos envoyées, modèle IA) sont lus à l'exécution (UPLOAD_DIR, MODELS_DIR) :
  // jamais copiés dans le livrable, même si le traçage croit les voir utilisés. Idem pour les sources.
  outputFileTracingExcludes: {
    "/*": ["./storage/**/*", "./backups/**/*", "./src/**/*"],
  },
  // Détourage (onnxruntime-node) : le traçage copie le module .node mais pas la bibliothèque partagée
  // libonnxruntime.so chargée à côté → ajoutée explicitement (Linux seulement : l'image Docker).
  outputFileTracingIncludes: {
    "/*": ["./node_modules/onnxruntime-node/bin/napi-v*/linux/**/*"],
  },
  // Développement uniquement : autorise l'ouverture du site depuis un téléphone sur le même Wi-Fi
  // (http://<adresse-du-Mac>:3000). Sans effet en production.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.16.*.*", "*.local"],
  // Développement uniquement : pas de bouton rond « N » (outils de Next.js) en bas à gauche, qui recouvrait le bas
  // du menu de l'admin (Paramètres, Mon compte). Les erreurs de compilation / d'exécution restent affichées.
  // Rien à faire en production : ce bouton n'y existe pas.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  experimental: {
    // Développement uniquement : pas de cache Turbopack sur disque (.next/dev/cache).
    // Next 16.4.6 : relancer `next dev` avec d'autres variables d'environnement (ex. base de test)
    // sur ce cache provoque une boucle de rechargement (ordre HMR « restart » à chaque connexion).
    // Coût : premier affichage de chaque page un peu plus lent après un redémarrage. Sans effet sur le build.
    turbopackFileSystemCacheForDev: false,
    serverActions: {
      // Envoi de photos : 8 Mo par fichier (src/lib/media.ts) + enveloppe de la requête. « Générer avec l'IA » :
      // photo principale (8 Mo max) + jusqu'à 3 photos de référence réduites dans le navigateur (≈ 0,5 Mo chacune).
      bodySizeLimit: "12mb",
    },
    // Le proxy (/admin) garde le corps des requêtes en mémoire : même limite que ci-dessus (10 Mo par défaut).
    // Caddy (production) doit accepter un peu plus : voir Caddyfile (request_body max_size).
    proxyClientMaxBodySize: "12mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
