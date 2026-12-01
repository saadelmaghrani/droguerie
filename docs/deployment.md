# Déploiement en production

Serveur Hetzner (VPS Linux) + Docker Compose. Fichiers : `Dockerfile`, `docker-compose.prod.yml`,
`Caddyfile`, `scripts/backup.sh`, `.env.production.example`.

```
Internet ──▶ caddy (80/443, HTTPS Let's Encrypt automatique)
                 └─▶ app (Next.js, port 3000 interne) ──▶ db (PostgreSQL 18, interne)
                         └─ volume « uploads » (photos)      └─ volume « pgdata »
             migrate : applique les migrations à chaque déploiement, puis s'arrête
             backup  : base + photos chaque nuit (02:00 UTC), 14 jours conservés
```

Seul Caddy est exposé sur Internet. La base n'a **aucun** port ouvert.

## 1. Préparer le serveur (une fois)

- VPS Hetzner : Ubuntu 24.04, **4 Go de RAM minimum** (le détourage IA charge un modèle de 170 Mo),
  x86 (CX…) ou ARM (CAX…) : l'image se construit sur le serveur, pour son processeur.
- Pare-feu Hetzner : ouvrir uniquement **22** (SSH), **80** et **443** (TCP) + **443 UDP** (HTTP/3).
- Installer Docker : https://docs.docker.com/engine/install/ubuntu/ (paquet `docker-compose-plugin` inclus).
- Nom de domaine : enregistrement **A** (et **AAAA** si IPv6) vers l'IP du serveur, AVANT le 1er démarrage
  (Caddy demande le certificat à Let's Encrypt au démarrage).

## 2. Premier déploiement

```bash
git clone <dépôt> /srv/droguerie && cd /srv/droguerie
cp .env.production.example .env.production && chmod 600 .env.production
nano .env.production            # tout remplir (secrets : openssl rand -hex 32)
mkdir -p /srv/droguerie-backups

DEPLOYMENT_VERSION=$(git rev-parse --short HEAD) \
  docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build

# Compte administrateur + paramètres du magasin (une seule fois ; sans danger si relancé)
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm migrate npx prisma db seed
```

Puis :
1. se connecter sur `https://<domaine>/admin`, changer le mot de passe (**Mon compte**) ;
2. retirer `ADMIN_PASSWORD` de `.env.production` ;
3. **Paramètres** : nom, logo, couleurs, bannière, téléphone, e-mail, description Google, réseaux sociaux (le seed les laisse vides ou neutres) ;
4. **Paramètres › Assistant IA** : clé API OpenAI du magasin, puis « Tester la clé » ;
5. **WhatsApp** : numéro par défaut ;
6. vérifier `https://<domaine>/api/health` → `{"status":"ok","database":"up"}`.

Astuce : `alias dc='docker compose -f docker-compose.prod.yml --env-file .env.production'` dans `~/.bashrc`.

## 3. Mettre à jour le site

```bash
cd /srv/droguerie && git pull
DEPLOYMENT_VERSION=$(git rev-parse --short HEAD) dc up -d --build
```

Les migrations s'appliquent automatiquement (service `migrate`) avant le redémarrage de l'application.
Interruption : quelques secondes. Un onglet admin resté ouvert sur l'ancienne version se recharge tout seul
(`deploymentId` dans `next.config.ts`).

Revenir à la version précédente : `git checkout <hash>` puis la même commande (⚠ seulement si aucune
migration n'a été ajoutée entre les deux versions ; sinon restaurer aussi la sauvegarde de la base).

## 4. Sauvegardes

Service `backup` : au démarrage puis chaque nuit à `BACKUP_HOUR_UTC` (UTC), dans `BACKUP_DIR` :
- `db-AAAA-MM-JJ_HHMM.dump` : base complète (format pg_dump « custom ») ;
- `uploads-AAAA-MM-JJ_HHMM.tar.gz` : toutes les photos.
Conservation : `BACKUP_KEEP_DAYS` (14 jours). Vérifier : `dc logs backup`.

### Sauvegardes hors serveur (indispensable)

Les sauvegardes ci-dessus sont sur le **même** serveur : elles ne protègent pas contre la perte du serveur.
Les recopier chaque nuit ailleurs, par exemple sur une Hetzner Storage Box (≈ 4 €/mois) :

```bash
# crontab -e (sur le serveur), après avoir configuré la clé SSH de la Storage Box
30 3 * * * rsync -a --delete -e "ssh -p 23" /srv/droguerie-backups/ uXXXXX@uXXXXX.your-storagebox.de:droguerie/
```

Sauvegarder aussi **`.env.production`** (gestionnaire de mots de passe) : sans `APP_ENCRYPTION_KEY`, la clé IA
enregistrée dans l'admin devient illisible (le magasin devrait la ressaisir).

### Restaurer

```bash
dc stop app
# Base (remplace TOUT le contenu actuel)
dc exec -T db dropdb -U droguerie droguerie
dc exec -T db createdb -U droguerie droguerie
dc exec -T db pg_restore -U droguerie -d droguerie --no-owner < /srv/droguerie-backups/db-AAAA-MM-JJ_HHMM.dump
# Photos
docker run --rm -v droguerie-prod_uploads:/data/uploads -v /srv/droguerie-backups:/b alpine \
  sh -c "rm -rf /data/uploads/* && tar -xzf /b/uploads-AAAA-MM-JJ_HHMM.tar.gz -C /data/uploads && chown -R 1001:1001 /data/uploads"
dc start app
```

Testé le 26/11/2026 : sauvegarde restaurée dans une base vierge (produits, images, compte admin) ✔.

## 5. Exploitation

| Besoin | Commande |
|---|---|
| État des services | `dc ps` |
| Journal du site (erreurs IA, connexions…) | `dc logs -f app` |
| Mot de passe admin oublié | `dc run --rm migrate npm run admin:reset-password` (interactif) |
| Redémarrer le site | `dc restart app` |
| Espace disque | `docker system df` · `du -sh /srv/droguerie-backups` |
| Nettoyer les anciennes images Docker | `docker image prune -f` |

## 6. Liste de contrôle avant la mise en ligne

- [ ] DNS du domaine vers le serveur ; `SITE_DOMAIN` et `SITE_URL` renseignés
- [ ] Secrets générés : `POSTGRES_PASSWORD` (lettres/chiffres), `APP_ENCRYPTION_KEY` ; `.env.production` sauvegardé hors serveur
- [ ] `DEMO_CLIENT_STAGE=0` (mode présentation client désactivé : commande directe, Commandes, Statistiques et IA visibles)
- [ ] `SEED_DEMO_DATA=false` (le seed refuse `true` en production) ; base de production **neuve**, jamais une copie
      de la base de développement (produits d'essai et photos d'outilmarket.ma non libres de droits)
- [ ] Mot de passe admin changé, `ADMIN_PASSWORD` retiré du fichier
- [ ] Paramètres renseignés : bannière, téléphone, e-mail, description Google, réseaux sociaux, logo
- [ ] Clé OpenAI du magasin enregistrée et testée ; plafond mensuel adapté (`AI_MONTHLY_BUDGET_USD`)
- [ ] `https://<domaine>/api/health` OK ; certificat HTTPS valide (cadenas)
- [ ] 1re sauvegarde présente (`dc logs backup`) et copie hors serveur configurée
- [ ] `https://<domaine>/sitemap.xml` déclaré dans Google Search Console

## Détails techniques

- **Image** (`Dockerfile`) : Debian slim (onnxruntime-node n'a pas de binaire musl/Alpine), Next.js
  `output: "standalone"` (≈ 64 Mo de code), utilisateur non-root, modèle ISNet intégré (MD5 vérifié au build).
  Le traçage n'embarque jamais `storage/`, `backups/`, `src/` (`outputFileTracingExcludes`) ; la bibliothèque
  `libonnxruntime.so` est ajoutée explicitement (`outputFileTracingIncludes`), sinon le détourage échoue.
- **Image `tools`** (cible `tools`) : dépendances complètes, pour `migrate`, le seed et les scripts admin.
- **Caddy** : HTTPS automatique, HTTP/3, compression zstd/gzip, HSTS, corps de requête limité à 13 Mo (au-dessus des 12 Mo acceptés par l'application),
  streaming sans tampon (`flush_interval -1`, nécessaire aux pages avec Suspense). Il remplace l'en-tête
  `X-Forwarded-For` par la vraie IP du visiteur (limitation des tentatives de connexion, statistiques).
- **Fuseau horaire** : ne jamais utiliser `AT TIME ZONE 'Africa/Casablanca'` en SQL (données fausses dans
  `postgres:18-alpine`) ; l'application calcule les dates en Node (`src/lib/timezone.ts`).
- `package-lock.json` complété avec le npm du conteneur (11.19) : le npm local (11.6) omettait une
  dépendance optionnelle Linux (`@emnapi/runtime`), ce qui faisait échouer `npm ci`.
- Test local de toute la pile : `.env.production` avec `SITE_DOMAIN=localhost`, `HTTP_PORT=8080`,
  `HTTPS_PORT=8443`, `BACKUP_DIR=./backups` → `https://localhost:8443` (certificat local de Caddy).
