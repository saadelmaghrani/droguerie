# Droguerie — Catalogue en ligne

Site vitrine d'une droguerie de gros au Maroc : catalogue de produits avec **prix facultatif, masqué par
défaut** (« Prix sur demande » ; affiché produit par produit sur décision du magasin), contact par
**WhatsApp** (numéro selon la catégorie du produit), espace administrateur, assistance IA pour les
fiches produits et statistiques de visite.

Cahier des charges : [`docs/cahier_des_charges.pdf`](docs/cahier_des_charges.pdf)

## Stack

Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · shadcn/ui · PostgreSQL 18 · Prisma 7 · Docker Compose ·
VPS Hetzner (Caddy) en production.

## Prérequis

- Node.js 24 LTS
- Docker Desktop (lancé)

## Installation

```bash
npm install                 # dépendances + génération du client Prisma
cp .env.example .env        # puis remplir les valeurs (mots de passe, compte admin)
npm run db:up               # démarre PostgreSQL (Docker)
npx prisma migrate deploy   # crée les tables
npm run db:seed             # paramètres, compte admin, données de démo si SEED_DEMO_DATA=true
npm run ai:model            # facultatif (IA) : modèle de détourage « fond blanc » (≈ 170 Mo, une seule fois)
npm run dev                 # http://localhost:3000
```

Espace administrateur : http://localhost:3000/admin (identifiants : `ADMIN_EMAIL` / `ADMIN_PASSWORD` du `.env`).

## Scripts

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Build de production (sortie `standalone`) — vérifie aussi TypeScript |
| `npm start` | Test local du build uniquement. **La production tourne dans Docker** (`node server.js`, voir `docs/deployment.md`) |
| `npm run lint` | Analyse du code (ESLint) |
| `npm test` | Tests unitaires (Vitest) |
| `npm run clean` | Supprime le cache de compilation `.next` (voir Dépannage) |
| `npm run db:up` / `db:down` | Démarrer / arrêter PostgreSQL |
| `npm run db:migrate -- --name <nom>` | Nouvelle migration après modification du schéma |
| `npm run db:seed` | Données initiales (relançable sans doublons) |
| `npm run admin:reset-password` | **Secours** : mot de passe admin oublié (voir `docs/authentication.md`) |
| `npm run db:studio` | Explorer la base dans le navigateur |
| `npm run import:demo -- <fichier.json>` | Produits de **démonstration** (dév. uniquement) : catégories, photo principale, sans doublon (voir `scripts/import-demo-products.ts`) |
| `npm run ai:model` | Télécharge le modèle de détourage (IA, fond blanc), empreinte vérifiée |

## Dépannage

**La page se recharge en boucle en développement** (`npm run dev`) : le cache de compilation
Turbopack (`.next/`) est dans un état incohérent. Cause identifiée (Next 16.4.6) : relancer `next dev` avec
d'autres variables d'environnement (ex. base de test) sur le cache disque de la session précédente. Le cache disque
de développement est donc désactivé (`turbopackFileSystemCacheForDev: false` dans `next.config.ts`).
Si la boucle revient malgré tout, arrêter le serveur avec `Ctrl + C`, puis :

```bash
npm run clean
npm run dev
```

Ce dossier ne contient que des fichiers générés : le supprimer ne fait rien perdre.
Arrêter toujours le serveur avec `Ctrl + C` plutôt que de fermer brutalement le Terminal.

## Documentation

| Document | Contenu |
|---|---|
| [`docs/database.md`](docs/database.md) | Tables, règles métier, recherche, migrations |
| [`docs/authentication.md`](docs/authentication.md) | Sessions admin, sécurité, règles à respecter |
| [`docs/admin-ui.md`](docs/admin-ui.md) | Interface admin : structure, ajouter une page, thème |
| [`docs/whatsapp.md`](docs/whatsapp.md) | Numéros WhatsApp : formats acceptés, règles métier |
| [`docs/categories.md`](docs/categories.md) | Catégories : champs, règles métier |
| [`docs/products.md`](docs/products.md) | Produits : recherche, filtres, règles de la fiche |
| [`docs/images.md`](docs/images.md) | Images : traitement, tailles, sécurité, stockage |
| [`docs/settings.md`](docs/settings.md) | Paramètres du magasin : cartes et fenêtres d'édition, champs, sécurité des liens |
| [`docs/site.md`](docs/site.md) | Site public : pages, visibilité, recherche, cache |
| [`docs/orders.md`](docs/orders.md) | Commande directe (bouton « Acheter ») : option par produit, formulaire, sécurité, page Commandes |
| [`docs/statistics.md`](docs/statistics.md) | Statistiques : indicateurs, collecte sans cookie, vie privée |
| [`docs/ai.md`](docs/ai.md) | IA à l'ajout d'un produit : fond blanc, images IA, texte, clé API du magasin, erreurs |
| [`docs/deployment.md`](docs/deployment.md) | Mise en production : Docker, Caddy (HTTPS), sauvegardes, restauration, liste de contrôle |

## Variables d'environnement

Voir [`.env.example`](.env.example) (développement) et [`.env.production.example`](.env.production.example)
(serveur) : chaque variable y est commentée. Les fichiers `.env*` ne doivent jamais être commités.
