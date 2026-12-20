# Intelligence artificielle

**En pause par défaut** : le magasin l'active dans **Paramètres › Assistant IA** (interrupteur, effet immédiat ;
valeur de départ : `AI_ENABLED` du `.env`) ; sinon le bouton
n'apparaît pas et le reste du site fonctionne normalement (Paramètres › IA indique « IA en pause »).

L'IA est proposée **à l'ajout d'un produit** (`/admin/produits/nouveau`), via un seul bouton
**« Générer avec l'IA »**, et pour l'**image des catégories** (bouton dans la fenêtre de la catégorie, génération
automatique des catégories créées depuis la page Catégories — jamais pour une catégorie créée avec un produit, `npm run categories:images` : voir `docs/categories.md` › « Image de la catégorie »). La fiche de modification n'a aucun assistant IA (seul le bouton
« Revenir à la photo d'origine » reste, pour annuler un fond blanc).

## Parcours (option B « hybride économique »)

1. L'admin choisit **1 à 4 photos du même produit** (`MAX_AI_PHOTOS`) : la **1re** (« Principale », changeable
   avec ★) est celle qui est traitée (fond blanc, images IA) et enregistrée ; les **suivantes**
   (« Référence » : dos, étiquette, détail) servent seulement à l'IA pour lire la marque, les inscriptions et les
   détails. Elles sont réduites dans le navigateur (1536 px, JPEG), revérifiées par le serveur
   (`readReferenceImage` : vrai format, pixels, EXIF) et **jamais écrites sur le disque ni publiées**. Puis il règle
   avant de cliquer sur **Générer avec l'IA** :
   - **Photos générées par l'IA** (option payante) : Aucune / 1 / 2 (défaut : Aucune ; indisponible sans clé OpenAI).
     Les **montages gratuits avec le produit d'origine** (studio, table en bois) ne sont plus proposés ici : ils
     sont dans la section « Photos » de la fiche (voir `docs/images.md`, « Montages avec le produit d'origine ») ;
   - **Notes pour l'IA** (facultatif, 500 caractères) : matière, marque, taille, usage, argument clé… Elles sont
     ajoutées à la consigne du texte, entre délimiteurs, comme **faits fiables à utiliser en priorité** ; l'IA a
     pour consigne de les traiter comme des informations, jamais comme des ordres (pas de prix, etc.).
   - **Coût estimé** affiché en direct (`src/lib/ai-costs.ts`, testé) : ≈ 0,001 $ (texte) + ≈ 0,05 $ par photo générée par l'IA ;
     chaque photo de référence ajoute ≈ 0,0002 $ au texte et ≈ 0,01 $ à **chaque** image IA (jetons d'image en
     entrée). Le plafond du site utilise des estimations plus prudentes (`plannedCostUsd`, `budget.ts`).
2. Le serveur enregistre la photo puis prépare en parallèle (**« Aucune » photo IA : ni détourage ni fond blanc —
   la photo envoyée est gardée telle quelle, arrière-plan compris**, et devient la photo principale ; un décor reste
   possible ensuite avec « Créer un montage ») :

| Résultat | Technique | Fidélité | Coût |
|---|---|---|---|
| Photo **d'origine** (« Aucune » photo IA) | Aucun traitement de l'image (seulement redressée et convertie en WebP, comme toute photo) | **Photo identique**, arrière-plan d'origine | Gratuit |
| Photo **fond blanc** (seulement avec 1 ou 2 photos IA) | Détourage local (ISNet) + pose à l'échelle 1:1 sur `#FFFFFF`, ombre douce | **Pixels du produit identiques** (testé) | Gratuit |
| ~~2 montages~~ (déplacés le 02/12/2026 dans la section « Photos », `montage-tool.tsx`) | Produit détouré posé sur un décor **dessiné par le code** (dégradés, veinage procédural) : aucune image tierce, aucun droit d'auteur | **Pixels identiques** (testé pour chaque décor) | Gratuit |
| **Nom + description + catégorie** | Petit modèle OpenAI « vision » (`gpt-6-luna` par défaut), Structured Outputs ; **toutes les photos** jointes, annoncées comme le MÊME produit (combinées, rien d'inventé) | Texte à relire | ≈ 0,001 $ |
| *Option* : **2 images IA** | OpenAI `images.edit`, qualité « medium », **photo de studio réaliste** (pas d'illustration ni de rendu 3D) ; image 1 = **packshot de face**, produit entier — **lot de petits articles** (agrafes, vis, forets…, détecté par l'IA texte) : **photo hybride**, voir « Photo hybride emballage + contenu » ; image 2 = **une autre vue, jamais un zoom** : l'**autre face réelle** de la 1re photo de référence (dos, côté, profil, bornes, étiquette — `REFERENCE_VIEW`, référence envoyée en 1re position), sinon le même produit **sous un autre angle** (trois-quarts, `ANGLE_RULE` : surface latérale sans aucun détail ajouté). Références : `REFERENCE_RULE` (copier les détails exacts, ne rien fusionner ni inventer) | **Redessinées** : texte/logo peuvent varier | ≈ 0,05 $ chacune |

   Durée : quelques secondes (≈ une minute avec l'option IA). Chaque partie peut échouer seule.
   Sans clé OpenAI : ni texte ni photo IA, la photo d'origine est gardée telle quelle.
3. **Aperçu complet avant enregistrement** (`draft-photos.tsx`) :
   - **Photos du produit** (3 au maximum, la 1re = principale) : **uniquement l'image IA** (ou les 2) en
     principale, badge « IA » — le fond blanc n'est pas gardé en parallèle. Sans image IA réussie : fond blanc
     (sinon photo d'origine). **« Aucune » photo IA : la photo d'origine, telle quelle** (`defaultDraftSelection`, testé). Montages gratuits : outil sous les photos (ajoutés comme des photos de l'admin). Emplacement **« Ajouter une photo »** tant qu'il reste de la place
     (photos de l'admin, enregistrées telles quelles). Flèches ← →, « Définir comme principale », ✕ (la dernière
     photo ne peut pas être retirée), « Remettre la photo générée retirée ». Aucune zone intermédiaire ;
   - nom et description recopiés dans le formulaire, **modifiables**.
4. **Créer le produit** : seules les photos de la liste sont rattachées, dans cet ordre ; le reste est supprimé.
   Avec le fond blanc, l'**originale est conservée** : bouton « Revenir à la photo d'origine » sur la fiche.

### Limites du détourage (constatées sur des photos réelles)

- Partie du produit **de même couleur que le fond** (flacon jaune sur fond jaune) : elle peut disparaître.
- Petits éléments colorés près d'un fond chargé (bouchon) : peuvent être coupés.
- Photos prises **du dessus** (pinceau posé à plat) : les montages « posés » paraissent peu naturels.
- Conseil photo : produit **debout, de face**, sur un fond uni **contrasté** (mur clair pour un produit foncé, et inversement).
  En cas de défaut : retirer le fond blanc et les montages, ajouter « Photo d'origine ».

### Budget

- `AI_MONTHLY_BUDGET_USD` (10 $ par défaut) : le site **refuse lui-même** tout appel payant qui dépasserait le
  plafond du mois (message « Plafond mensuel des dépenses IA du site atteint »). Les photos locales continuent.
- Paramètres › IA : coût estimé du mois / plafond, avec jauge.
- Recommandé en plus : plafond sur le compte OpenAI (Billing › Limits).

Pourquoi pas « d'autres côtés » : générer une vue de côté ou de dos obligerait l'IA à **inventer** des
faces jamais photographiées. Les montages et images IA gardent la face visible (règle reconfirmée le
26/11/2026) ; la 2e image IA varie la perspective, le cadrage, la lumière ou le décor, sans révéler de face cachée.

## Données

- `product_drafts` : la photo envoyée, en attente. `consumed_at` renseigné à la création du produit.
  Brouillon abandonné (page quittée, « Recommencer ») : fichiers supprimés ; automatiquement après 24 h.
- `ai_generations` : une ligne par partie (`IMAGE_STUDIO` : fond blanc, `IMAGE_SCENE` : mises en scène IA, `TEXT`,
  `IMAGE_CATEGORY` : image de catégorie, liée par `category_id`), liée au brouillon
  (`draft_id`) puis au produit. Statut PENDING → ACCEPTED / REJECTED, ou FAILED avec la cause.
  Jetons et coût estimé conservés.
- `product_images.source` : `AI_STUDIO` (fond blanc ou montage : produit d'origine), `AI_GENERATED` (mise en scène IA, badge « Générée par l'IA »).
- Le serveur ne fait jamais confiance aux clés de fichiers envoyées par le navigateur : il ne reçoit que
  l'identifiant du brouillon et la **liste ordonnée** des emplacements retenus (`original`, `studio`,
  `ai-0`, `ai-1` ; 3 au maximum), nettoyée par `normalizeOrder()` (`draft-order.ts`, testé).

## Compte OpenAI et facturation (à expliquer au client)

- Compte OpenAI **du magasin** sur https://platform.openai.com, **≠ abonnement ChatGPT** (qui ne
  donne pas accès à l'API).
- Paiement à l'utilisation (Billing) ; fixer un plafond mensuel (Billing › Limits).
- Clé API : saisie par le commerçant dans **Paramètres › Assistant IA** (voir ci-dessous), ou à défaut
  `OPENAI_API_KEY` dans le `.env` du serveur.
- **Paramètres › Assistant IA** (vu par le commerçant) : activé / désactivé / indisponible, **clé API**
  (masquée, saisie / remplacement / test / suppression), utilisations et coût estimé du mois, dernière alerte
  en langage simple. Le diagnostic technique est dans le journal du serveur (voir « Erreurs »).

## Configuration (`.env`)

| Variable | Rôle |
|---|---|
| `AI_ENABLED` | Valeur de départ de l'interrupteur (défaut : pause). Dès que le magasin règle **Paramètres › Assistant IA › Activer l'assistant IA**, ce choix (`store_settings.ai_enabled`) prime, sans redémarrage |
| `OPENAI_API_KEY` | Clé de **repli**, utilisée seulement si le magasin n'a pas enregistré la sienne dans l'admin. Jamais préfixée `NEXT_PUBLIC_` |
| `APP_ENCRYPTION_KEY` | Secret (≥ 32 caractères, `openssl rand -base64 32`) qui chiffre la clé saisie dans l'admin. **Obligatoire** pour l'enregistrer. Ne jamais le changer ni le perdre |
| `OPENAI_MODEL` | Modèle texte + lecture de photo (défaut `gpt-6-luna`, le plus économique) |
| `OPENAI_IMAGE_QUALITY` | Qualité des photos IA : `medium` (défaut) ou `high` (textes de l'emballage plus nets, ≈ 4 fois plus cher) |
| `OPENAI_WEB_SEARCH` | Recherche web du modèle texte : `auto` (défaut) ou `off`. Voir « Contexte métier et vérification web » |
| `OPENAI_REASONING_EFFORT` | Réflexion du modèle texte : `low` (défaut), `none`, `medium`, `high`, ou `default` (réglage du modèle, paramètre non envoyé). Voir « Vitesse » |
| `OPENAI_IMAGE_MODEL` | Modèle des mises en scène IA optionnelles (défaut `gpt-image-2.5-sunburst`) |
| `AI_MONTHLY_BUDGET_USD` | Plafond mensuel des dépenses IA du site (défaut 10) |
| `MODELS_DIR` | Dossier du modèle de détourage (défaut `./storage/models`) |
| `OPENAI_BASE_URL` | Tests uniquement (faux serveur OpenAI) |

Modèle de détourage : `npm run ai:model` une fois par machine **et sur le serveur de production**
(≈ 170 Mo, ISNet, licence Apache-2.0, MD5 vérifié), exécuté par `onnxruntime-node` (MIT).
`@imgly/background-removal-node` écarté : licence AGPL.

## Catégorie automatique

Lors de l'analyse des photos (« Générer avec l'IA »), l'IA reçoit la **liste complète** des catégories
(codes C1, C2…, masquées comprises), chacune avec **le nombre de produits et jusqu'à 6 exemples de produits déjà
rangés dedans** (publiés d'abord, puis les plus récents ; noms nettoyés et raccourcis — `withCategoryExamples`,
`product-text-prompt.ts`, testé), par ex. « C2 : Peinture (7 produits) — ex. : « Rouleau anti-goutte 180 mm », … ».
Consigne : comparer le nouveau produit à ces exemples (même famille, même usage, même rayon) — c'est ainsi que le
magasin range son catalogue ; les noms d'exemples sont des données, pas des instructions. Puis l'IA applique la
première règle qui s'applique :
1. une catégorie existante est **dédiée** à la famille du produit (synonymes compris) → `category_ref` ;
2. seule une catégorie **large** pourrait l'accueillir (« Quincaillerie », « Outillage »…) ET le produit appartient
   à une **famille distincte et utile** au catalogue (vis → « Visserie », cadenas → « Cadenas et serrures ») →
   `new_category` + la catégorie large en `fallback_ref` (proposée en alternative au magasin) ;
3. une catégorie convient et le produit n'a pas de famille distincte (article isolé) → `category_ref` ;
4. aucune ne convient → `new_category`.

Garde-fou serveur (`src/lib/category-match.ts`, testé) : un nouveau nom équivalent à une catégorie existante est
**rattaché à l'existante** — pas de doublon. Équivalent = mêmes mots aux accents / majuscules / pluriel / petits
mots / mots génériques près, variantes de famille (« Vis » = « Visserie », « Boulons » = « Boulonnerie »,
« Ampoules » = « Éclairage », « Adhésifs » = « Colles »), même adresse, ou énumération (« Colles » ⊂ « Colles et
adhésifs », « Chevilles » ⊂ « Chevilles & fixations »). Une catégorie plus précise n'est pas un doublon
(« Outillage à main » ≠ « Outillage », « Peinture » ≠ « Accessoires de peinture »).

Formulaire « Nouveau produit » :
- catégorie existante → sélectionnée, mention « Catégorie choisie par l'IA » ;
- nouvelle → option « Nom (nouvelle) » sélectionnée, mention « Nouvelle catégorie proposée par l'IA… créée
  automatiquement à l'enregistrement » et, pour une famille spécifique, bouton « Classer plutôt dans « Quincaillerie » » ;
- une catégorie déjà choisie par l'admin avant la génération n'est jamais remplacée ;
- seul un **code existant** est accepté (`resolveCategory` → id de la base), et la catégorie n'est appliquée que si
  elle figure dans la liste du formulaire (supprimée entre-temps → ignorée, choix manuel) ; idem pour l'alternative ;
- modifiable avant (menu) et après l'enregistrement (fiche).

Création : à « Créer le produit », dans la **même transaction** que le produit (`findOrCreateCategory`,
`src/server/categories/service.ts`) : nouvelle vérification anti-doublon, adresse unique (`-2`, `-3`…),
placée en fin de liste, visible. Message « Catégorie « X » créée automatiquement ». Rien n'est créé si l'admin
choisit une autre catégorie ou abandonne. IA désactivée ou en échec : choix manuel inchangé ; la création
manuelle d'une catégorie se fait toujours dans Catégories.

## Clé API gérée par le magasin (Paramètres › Assistant IA)

Ordre de priorité (`resolveApiKey()`, `src/server/ai/client.ts`, relu à chaque appel — aucun redémarrage) :
1. **clé enregistrée dans l'admin** (`store_settings.openai_api_key_encrypted`) ;
2. sinon `OPENAI_API_KEY` du `.env` (repli) ;
3. sinon aucune → erreur `not_configured` : « Aucune clé API OpenAI n'est configurée. Renseignez-la dans
   Paramètres › Assistant IA… ».

Clé enregistrée mais **indéchiffrable** (`APP_ENCRYPTION_KEY` changée ou absente) → erreur `key_unreadable`,
**sans** repli sur le `.env` (sinon le magasin croirait utiliser sa clé) : il doit la ressaisir.

Sécurité :
- **chiffrée** en base (AES-256-GCM, `src/server/crypto/secret-box.ts`, testé) : illisible dans une sauvegarde
  ou un export de la base ; le secret `APP_ENCRYPTION_KEY` n'est que dans le `.env` du serveur ;
- **jamais renvoyée au navigateur** : la page ne reçoit que la provenance, les 4 derniers caractères
  (`openai_api_key_last4`, affichés `••••••••abcd`) et la date ; le champ de saisie (`type="password"`) est vide ;
- jamais écrite dans le journal (seulement `sk-…abcd`) ;
- actions `src/server/ai/key-actions.ts` : `requireAdmin()` d'abord, format vérifié (`inspectApiKey`) avant
  enregistrement ou test.

« Tester la clé » : teste la clé **saisie** (avant de l'enregistrer) ou, champ vide, la clé en service — une
requête de quelques jetons (coût négligeable) qui vérifie la clé ET le crédit ; message adapté à chaque cas
(clé refusée, expirée, crédit épuisé, limite atteinte, OpenAI injoignable…).

## Clé `.env` : provenance, contrôle et rechargement

**D'où vient la clé ?** Next.js cherche `OPENAI_API_KEY` dans cet ordre et garde la PREMIÈRE trouvée :
1. variable du système (exportée dans le terminal, Docker, hébergeur) ;
2. `.env.development.local` / `.env.production.local` ;
3. `.env.local` ;
4. `.env.development` / `.env.production` ;
5. `.env`.

Règle du projet : **la clé est uniquement dans `.env`** (aucun `.env.local`, aucun `export` dans `~/.zshrc`).

**Contrôles mis en place** (`src/server/ai/key-check.ts`, testé ; `key-status.ts`) :
- au démarrage du serveur (`src/instrumentation.ts`, si l'assistant est activé), une ligne `[IA] Clé OpenAI : …`
  dans le journal : format, fichier de provenance, conflit éventuel ;
- avant chaque appel : une clé mal formatée n'est PAS envoyée à OpenAI (erreur `malformed_key`) ;
- chaque échec : `logAiError()` écrit le type, la consigne technique et l'indice `sk-…abcd` de la clé utilisée ;
- Paramètres › Assistant IA (commerçant) : seulement « activé / désactivé / indisponible », la consommation,
  la dernière alerte en langage simple et la clé API masquée (« Tester la clé ») — aucun détail technique ;
- les échecs liés à la clé enregistrent son indice : si la clé a été changée depuis, l'ancienne alerte n'est
  plus affichée.

**Recharger après modification du `.env` :**
- en local (`npm run dev`) : rechargé automatiquement à l'enregistrement (Next.js surveille les fichiers `.env*`) ;
  le client OpenAI est recréé dès que la clé change (aucune ancienne clé en cache) ;
- en production (`npm start` / Docker) : le `.env` n'est lu qu'au démarrage → redémarrer le site.
  Le `.env` du serveur est distinct de celui de l'ordinateur de développement.

## Sécurité

- Clé lue uniquement par `src/server/ai/client.ts` (`import "server-only"`). Vérifié par test : absente
  du HTML et du JavaScript envoyés au navigateur.
- Chaque action (`src/server/ai/actions.ts`) commence par `requireAdmin()`.
- `store: false` pour les appels texte : OpenAI ne conserve pas les échanges.

## Erreurs

**Deux niveaux de messages** (`src/server/ai/errors.ts`) :
- `AI_MESSAGES` — affichés dans l'admin, en langage commerçant : jamais de nom de fichier, de variable, de
  code HTTP ni de commande ; toujours une issue (« remplissez la fiche manuellement »). Garanti par un test.
- `TECH_HINTS` — consigne technique pour le prestataire, écrite **uniquement dans le journal du serveur** par
  `logAiError()` (type d'erreur, consigne, détail OpenAI, indice de clé `sk-…abcd`).

| Cas | Code OpenAI | Affiché à l'admin | Journal serveur (extrait) |
|---|---|---|---|
| Clé absente / mal formatée / refusée / expirée, accès refusé, modèle inconnu, détourage non installé | — / 401 / 403 / 404 | « L'assistant IA n'est pas disponible pour le moment. Vous pouvez remplir la fiche manuellement. Si cela dure, contactez votre prestataire. » | `expired_key — HTTP 401 expired_secret_key : nouvelle clé…, remplacer OPENAI_API_KEY dans le .env…` |
| Crédit épuisé | 429 `insufficient_quota` | « Le crédit de l'assistant IA est épuisé… » | `billing — HTTP 429 insufficient_quota…` |
| Plafond OpenAI / plafond du site | 429 `*_limit_exceeded` / — | « La limite de dépenses… » / « Le plafond mensuel… » | `spend_limit` / `budget — AI_MONTHLY_BUDGET_USD…` |
| Trop de demandes | 429 autres | « L'assistant IA est très sollicité… » | `rate_limit` |
| OpenAI en panne / injoignable | 5xx / connexion | « Service IA temporairement indisponible / injoignable… » | `unavailable` / `network` |
| Réponse inutilisable | — | « L'IA n'a pas pu proposer de résultat cette fois-ci… » | `bad_response` + détail |
| Aucun produit net sur la photo | — | « Aucun produit net n'a été détecté… » | `no_subject` |

Où lire le diagnostic : terminal de `npm run dev` en local ; `docker compose logs app` (ou équivalent) en production.
Lignes à chercher : `[IA] Clé OpenAI : …` (au démarrage) et `[IA] Brouillon …` / `[IA] Test de connexion : …`.

**IA désactivée ou en panne : rien n'est bloqué.** Assistant désactivé (Paramètres, ou `AI_ENABLED` tant que l'interrupteur n'a jamais été réglé) : la carte « Générer
avec l'IA » est masquée et l'encadré des Paramètres indique « Assistant IA désactivé ». En cas d'échec, la partie
concernée est marquée « non générée » et la fiche se remplit à la main ; photos, création, modification,
remplacement, suppression et photo principale fonctionnent normalement (vérifié de bout en bout dans les deux cas).

## Code

| Fichier | Rôle |
|---|---|
| `src/server/ai/client.ts` | Clé, modèle, client OpenAI (serveur uniquement) |
| `src/server/ai/key-check.ts`, `key-status.ts`, `src/instrumentation.ts` | Contrôle de la clé : format, provenance, conflits, journal de démarrage (testé) |
| `src/server/ai/errors.ts` | Erreurs → messages en français (testé) |
| `src/server/ai/draft-service.ts` | Brouillon : génération parallèle, rattachement des choix, nettoyage |
| `src/server/ai/studio-cutout.ts` | Détourage, fond blanc, montages studio / table (testé : pixels identiques, photo vide refusée) |
| `src/server/ai/scenes-openai.ts` | Option : 2 images OpenAI (face principale + autre face ou autre angle), consigne stricte |
| `src/server/ai/budget.ts` | Plafond mensuel du site |
| `src/server/ai/product-text.ts`, `product-text-prompt.ts` | Nom + description (testé), test de connexion, résumé du mois |
| `src/server/ai/actions.ts` | Actions serveur (`requireAdmin()` en premier) |
| `src/app/admin/(protected)/produits/_components/new-product-ai.tsx` | Carte « Générer avec l'IA » |
| `src/app/admin/(protected)/produits/_components/draft-photos.tsx` | Aperçu et choix des photos |
| `src/app/admin/(protected)/parametres/_components/ai-*.tsx` | Encadré des Paramètres |

## Photos « Générées par l'IA » : fond blanc pur par défaut

- **Par défaut** (`sceneBackground = "white"`) : consignes `WHITE_PROMPTS` (`src/server/ai/scenes-openai.ts`) —
  packshot e-commerce sur blanc pur `#FFFFFF`, produit centré, entier et net ; interdits : atelier, table, sol,
  mur, accessoires, dégradé, fond coloré/gris, reflet. Les règles strictes de fidélité au produit restent.
- **Garantie** (`enforceWhiteBackground`) : l'image renvoyée par OpenAI est détourée localement puis recadrée
  comme la photo principale (`composeWhite` : #FFFFFF, centré, 12 % de marge). Repli si détourage impossible :
  pixels quasi blancs (≥ 240) forcés à #FFFFFF (`whitenNearWhite`).
- **Toujours fond blanc** (depuis le 02/12/2026) : le choix « Fond des photos IA » a été retiré de la carte
  « Générer avec l'IA » ; le serveur impose `sceneBackground = "white"` (`parseDraftOptions`, `ai-costs.ts`, testé) et
  ignore toute autre valeur envoyée. Les consignes `SCENE_PROMPTS` (« scene ») restent dans le code mais ne sont plus
  utilisées. Décor gratuit (studio, table) : montages de la section « Photos ».
- Libellés (`aiSceneLabel`, `draft-order.ts`) : « Fond blanc · produit entier » / « Fond blanc · autre face (photo 2) »
  ou « Fond blanc · autre angle » ; idem « Mise en scène · … ». Les montages (section Photos) partent de la photo
  choisie par l'admin : pour l'autre face, choisir la photo du dos comme photo de départ.
- **Deux vues différentes, jamais un zoom** (depuis le 01/12/2026, remplace le gros plan + `detailCrop`) : la 2e image
  montre l'autre face réelle fournie, ou un autre angle de prise de vue. Les deux images sont recentrées sur blanc pur
  (`enforceWhiteBackground`). Conseil : pour une vue du dos (bornes, étiquette arrière…), ajoutez cette photo en
  **2e position** dans la carte « Générer avec l'IA ».
- Chaque variante = un appel distinct avec sa propre consigne et ses photos dans son propre ordre (`sceneInputOrder` :
  la vue à reproduire en premier), stocké dans son propre fichier.

## Photo principale après génération

- **Par défaut** (`defaultDraftChoice`, `draft-photos.tsx`) : fond blanc (détourage), sinon la photo d'origine,
  — remplacé par : **uniquement les images IA** si au moins une a réussi, sinon fond blanc (sinon photo d'origine)
  (`initialDraftOrder`, testé).
- **Photos ajoutées à la main avant la création** : envoyées comme `"upload"` dans l'ordre choisi.
  `attachDraftToProduct` place les photos générées à leur position finale et laisse ces emplacements libres ;
  les fichiers sont ensuite envoyés (1er emplacement libre), puis `compactProductImages` referme un trou si un
  envoi a échoué. Sans photo générée retenue, le brouillon est simplement supprimé (`discardProductDraftAction`).
- **Photo d'origine = sauvegarde** (`attachDraftToProduct`) : si elle n'est pas dans la liste, l'originale n'est
  PAS publiée ; elle est gardée dans `original_storage_key` de la principale → « Revenir à la photo d'origine ».
  Si l'admin l'ajoute à la liste, elle est publiée et aucune sauvegarde n'est faite (un même fichier ne doit pas
  être référencé deux fois : sa suppression effacerait l'autre).


## Catégorie proposée : réutiliser les catégories existantes (02/12/2026)

- **Contexte envoyé** (`withCategoryExamples`, `product-text-prompt.ts`) : pour chaque catégorie, le nombre de produits,
  les **mots-clés** les plus fréquents des noms de TOUS ses produits (8 au plus ; sans mesures, couleurs, codes
  modèles ni conditionnement) et jusqu'à 6 exemples de noms (publiés et récents d'abord).
- **Consigne** : règle 1 « produit semblable déjà rangé » → la catégorie existante est OBLIGATOIRE, même si son nom est
  large ou inhabituel (ex. « meroni ») ; puis catégorie dédiée ou synonyme ; puis catégorie large existante (plus de
  famille « plus précise » créée à côté) ; nouvelle catégorie SEULEMENT si aucune ne convient réellement.
- **Garde-fou serveur** (`categoryFromSimilarProducts`, appelé par `resolveCategory` avec le nom proposé) : si l'IA
  propose malgré tout une nouvelle catégorie (ou aucune) alors que des produits semblables sont déjà rangés (même
  1er mot significatif — le type ou la marque — ou 2 mots significatifs en commun), leur catégorie est retenue (celle
  qui en contient le plus ; à égalité, rien n'est imposé). Un choix de catégorie existante par l'IA n'est jamais
  modifié. Testé par `ai.test.ts`.

## Photo avec emballage, carton ou notice (03/12/2026)

- **Texte** (`PRODUCT_TEXT_INSTRUCTIONS`) : emballage, boîte, étiquette, plaque signalétique, code-barres et notice sont
  lus en entier ; marque, référence modèle, dimensions, contenance, matière, puissance, tension, normes… servent au nom
  (modèle inclus s'il aide à identifier), à la catégorie et à la description. Le produit décrit est l'objet, pas son
  carton (sauf contenant = produit vendu). Ni code-barres (EAN), ni numéros de lot, ni mentions légales.
- **Photos IA** (`PRODUCT_ONLY_RULE`, `scenes-openai.ts`, ajoutée à chaque consigne) : seul le produit physique est
  gardé ; carton, blister, emballage plastique, étiquettes volantes, notices, papiers, sol / fond d'atelier, outils,
  mains et objets secondaires sont supprimés. Exceptions : contenant qui EST le produit vendu (pot, bidon, tube, sac,
  cartouche…) gardé avec son étiquette ; boîte fermée seule → la boîte, propre et centrée, rien d'inventé. Une photo de
  référence montrant la boîte ou la notice sert seulement à lire les détails (jamais dessinée).
- **Limite** : la photo principale « fond blanc » (détourage local ISNet, gratuit, sans consigne) garde l'objet le plus
  visible ; si le carton est au premier plan, préférer une photo du produit seul ou les photos IA.

## Vitesse (10/12/2026)

**Mesures** (base de dev, 12/2026) — durées par partie enregistrées dans `ai_generations.duration_ms` :

| Partie | Médiane avant | Remarque |
|---|---|---|
| Nom + description (`gpt-6-luna`) | **9,5 s** (jusqu'à 26 s) | étape la plus longue sans photos IA |
| Fond blanc (détourage local) | 2,9 s | |
| Photo IA (`gpt-image-2.5-sunburst`, option) | **24 s** (jusqu'à 65 s) | la plus longue quand elle est demandée |
| Enregistrement d'une photo 12 Mpx (4 tailles) | 1,1 s sur Mac M, nettement plus sur le serveur (1 vCPU) | avant toute autre étape |
| Catégories + exemples (base), photo de référence | 0,2 s / 0,3 s | négligeables |

Appel texte seul, même photo (4 produits, dont 3 au rangement ambigu : DA-60, croisillons, brosse) :
réflexion par défaut du modèle (`medium`) **3,6 à 6,8 s** ; `low` **1,7 à 5,5 s** ; `none` 1,6 à 3,4 s.
**Même catégorie choisie dans tous les cas** ; `none` écrit des descriptions plus courtes (225 à 300 caractères
contre 300 à 440). `minimal` est refusé par ce modèle.

**Optimisations appliquées**
1. `reasoning.effort = "low"` pour le texte (`aiReasoningEffort`, `OPENAI_REASONING_EFFORT`) ; si un autre modèle
   refuse ce réglage, l'appel est refait sans lui (journalisé) au lieu d'échouer.
2. Le texte part chez OpenAI **dès réception**, sur une copie 800 px lue en mémoire (`readReferenceImage`), sans
   attendre l'enregistrement de la photo ni le détourage (`createProductDraft`).
3. Photo principale **réduite dans le navigateur** à 2400 px (plus grande taille conservée), JPEG 0,92 : ≈ 1,4 Mo au
   lieu de 4 à 8 Mo → envoi et traitement serveur plus courts, métadonnées (GPS) retirées dès le téléphone.
4. Photos de référence lues **en parallèle** ; nettoyage des brouillons abandonnés **en arrière-plan**.
5. Affichage : « Préparation des photos… » puis « Génération en cours… » avec **secondes écoulées** et durée
   habituelle de chaque partie.
6. Journal du serveur, à chaque brouillon : `[IA] Brouillon … prêt en 3.3 s — photo enregistrée 0.8 s, texte 2.9 s,
   fond blanc 3.3 s` (temps écoulé depuis le début à la fin de chaque partie).

Sans photos IA, le temps d'attente devient celui de la partie la plus longue entre le texte (≈ 2 à 5 s) et le fond
blanc (≈ 3 s), au lieu de « photo enregistrée + texte (≈ 10 s) ». Avec photos IA, elles restent l'étape la plus longue
(≈ 25 s, imposée par le modèle d'image) : piste suivante, afficher texte et fond blanc dès qu'ils sont prêts
pendant que les photos IA continuent (demande de revoir la sélection des photos du formulaire).

## Photo hybride emballage + contenu (11/12/2026)

Pour un **lot de petits articles vendu en boîte / étui / blister / sachet** (agrafes, vis, clous, chevilles, forets,
lames, piles…), la **1re photo IA** n'est plus redessinée : c'est une composition (`contents-sample.ts`, testé).

1. **Détection par l'IA texte** (même appel que le nom et la description, `PRODUCT_TEXT_SCHEMA.contents`) :
   `show` (vrai seulement si l'apparence d'une pièce est certaine : pièce photographiée, dessin ou cotes imprimés ;
   jamais pour un outil, un appareil ou un contenant-produit), `item_en` (description précise en anglais, sans
   marque ni texte), `count` (1 à 5), `width_ratio` (largeur réelle de l'échantillon / largeur de l'emballage).
   Lecture bornée et nettoyée (`contentsSampleOf`). Les photos IA attendent ce résultat (≈ 3 s).
2. **Emballage = vraie photo détourée** (ISNet local, détourage partagé avec la photo fond blanc) : jamais
   redessiné, textes, logo et couleurs intacts au pixel près (testé).
3. **Seul l'échantillon est généré** : OpenAI `images.generate` (modèle d'image, 1024 × 1024, `quality: medium`,
   `background: transparent`, PNG), consigne « ONLY … isolated, no box, no text, no logo » ; fond opaque malgré
   la demande → détourage local de toutes les pièces.
4. **Composition par le code** : blanc pur, emballage à droite, échantillon devant à gauche (base plus basse = plan
   avant), sur le bas de l'emballage (le haut, marque et référence, reste dégagé), agrandi pour être lisible
   (× 1,4 de l'échelle réelle, 50 à 90 % de la largeur de l'emballage, 45 % de sa hauteur au plus), ombres de
   contact. Libellé « Emballage d'origine + contenu (IA) » ; avertissement adapté (seul le contenu est généré).

Sinon (pas de lot détecté, texte en échec) : photo IA classique. La 2e photo IA reste une autre vue. Le prompt de
redessin ne montre jamais de contenu (boîte fermée seule). **« Aucune »** : photo d'origine telle quelle.
Coût identique (une image par photo IA).

## Apprentissage des corrections de catégorie (11/12/2026)

Le magasin corrige l'IA, l'IA s'en souvient (`src/server/ai/category-corrections.ts`, testé ; table
`category_corrections`).

**Enregistrement** d'une correction (nom du produit → catégorie finale, catégorie précédente, origine, date) :
- **création** : catégorie proposée par l'IA (champ caché `aiCategorySuggestion` du formulaire) **non retenue** —
  autre catégorie existante choisie, ou catégorie existante préférée à la nouvelle catégorie proposée (`AI_SUGGESTION`) ;
- **modification** : catégorie d'un produit changée, quel que soit le produit (`EDIT`, dans la transaction).
Rien si la catégorie ne change pas. 500 corrections gardées au plus ; supprimer une catégorie supprime ses corrections.

**Utilisation** à chaque « Générer avec l'IA » :
1. **Consigne** : section « Corrections du magasin » (30 plus récentes, une par produit — même nom : la plus récente
   gagne), produit → code de catégorie ; règle **0, prioritaire** : même produit ou même type et usage → ce code.
2. **Garantie serveur** (`learnedCategory`) : nom proposé (ou saisi) **nettement semblable** à un produit corrigé —
   mêmes mots significatifs, ou même type (1er mot) + 2 mots communs, ou ≥ 60 % de mots communs — → catégorie de la
   correction la plus récente, quelle que soit la réponse de l'IA. Simple ressemblance de famille : l'IA décide (règle 0).
3. Écran : « **Catégorie appliquée d'après vos corrections** (comme « … ») ». La modifier enregistre une nouvelle
   correction, qui l'emporte ensuite.

## Contexte métier et vérification web (12/12/2026)

**Consigne** (`PRODUCT_TEXT_INSTRUCTIONS`, testée) : droguerie-quincaillerie **professionnelle** au Maroc et ses rayons
(quincaillerie, outillage et consommables, droguerie et entretien, peinture, plomberie et sanitaire, électricité, gaz,
EPI, jardin) ; **terminologie exacte** (foret / mèche, cheville, vis autoforeuse, raccord, flexible, gaine ICTA, H07V-U…) ;
unités normalisées (« Ø 8 × 160 mm », « 2,5 L ») ; style aligné sur les noms d'exemples du catalogue.
- **Nom** : TYPE précis + caractéristique principale + MARQUE + RÉFÉRENCE / modèle + dimensions, contenance ou quantité
  (« Foret béton SDS-Plus Bosch Ø 8 × 160 mm », « Agrafes Uni Guard 131/6 mm (boîte de 5 000) »).
- **Description** : 2 à 4 phrases naturelles et vendeuses (produit, usage, ce qu'il apporte, caractéristiques connues)
  + points « - » si utile ; ton simple, sans jargon technique quand le produit n'en a pas besoin ; rien d'incertain
  (dimension, norme, compatibilité) ; jamais de lien. Une information absente n'est jamais annoncée (« non précisé »,
  « Modèle et compatibilité non précisés »…) : consigne + filet `stripMissingInfo` qui retire ces phrases.

**Recherche web** (outil OpenAI `web_search`, `OPENAI_WEB_SEARCH=auto`) :
- **permise** à chaque génération : le modèle cherche **seulement si une marque, une référence ou un modèle est
  lisible**, la fiche du fabricant ou d'un revendeur spécialisé, pour le MÊME modèle ; la photo et les indications du
  magasin l'emportent en cas de doute ;
- **imposée** (`tool_choice: required`) si le magasin a saisi une marque, une référence, ou un code produit dans ses
  indications (`shouldForceWebSearch` : « GSR 18V-55 », « DA-60 », « 131/6 »…) ;
- réglages : pays de référence Maroc, contexte de recherche réduit (`low`) ; modèle sans recherche web → appel refait
  sans (journalisé) ;
- **sources** (https, 5 au plus) affichées sous « Nom et description » : « Vérifié sur le web : … » ; jamais dans la
  fiche (liens, adresses et « (source : …) » retirés du nom et de la description, `stripWebCitations`) ;
- **coût** : ≈ 0,01 $ par recherche, ajouté au coût affiché, à l'historique (`ai_generations`) et au plafond du site.
  Durée : quelques secondes de plus pour le texte (les photos IA l'attendent 35 s au plus).

## Photo studio IA : emballage restauré + pièces (12/12/2026)

Rendu visé : photo studio e-commerce soignée, sur blanc pur (`scenes-openai.ts`, testé).
- **Emballage gardé quand il EST le produit vendu** (`PRODUCT_ONLY_RULE`) : contenant (pot, flacon, tube…), **carte /
  blister / carte à suspendre / petite boîte de pièces** (injecteurs, vis, chevilles, agrafes, embouts…), boîte fermée
  seule. Sinon (outil, appareil) : produit seul.
- **Restauration studio** (`PACKAGING_RESTORE_RULE`, les 2 photos IA) : emballage redessiné **neuf** — à plat, droit,
  bords nets — sans film froissé, plis, reflets parasites, poussière, étiquette de prix ni coins abîmés ; blister
  transparent et propre. **Forme, couleurs, mise en page, logo et CHAQUE texte, référence, calibre, diamètre et
  pictogramme recopiés à l'identique** ; texte illisible → zone neutre (jamais de lettres inventées). ⚠ C'est un
  redessin : à vérifier (l'écran le rappelle).
- **Pièces** (`SMALL_PARTS`, image 1) quand l'IA texte a détecté un lot (`contents` : pièce en anglais, nombre) : pièces
  visibles sur la carte / dans le blister gardées nettes, et **1 à 5 pièces posées devant**, à l'échelle, ombre douce,
  sans couvrir la marque ni les références ; image non re-détourée (fond seulement blanchi : pièces gardées).
  Libellé « Studio IA : emballage restauré + pièces ».
- **Informations produit** transmises comme données : nom (proposé ou saisi), **référence**, notes (jamais écrits dans
  l'image ; les textes imprimés viennent des photos seulement).
- **2 photos IA d'un lot de pièces** : la 2e est la **photo hybride** fidèle au pixel (emballage d'origine + échantillon,
  « Photo hybride emballage + contenu ») pour comparer avec la version restaurée.
- Qualité : `OPENAI_IMAGE_QUALITY` (`medium` par défaut ; `high` pour des textes d'emballage plus nets, ≈ 4 × le coût).



## Recherche par image (site public)

Bouton caméra dans les champs de recherche (en-tête, accueil, catalogue, page introuvable). Le visiteur choisit ou prend une photo
(`accept="image/*"`), elle est réduite dans le navigateur (1024 px), envoyée à `POST /api/search/image`, et les produits trouvés
s'affichent dans une fenêtre.

- **Affichage** : le bouton n'existe que si l'IA est activée (Paramètres › Assistant IA) ET une clé est configurée (même clé et même
  modèle que le reste de l'IA, `OPENAI_MODEL`). Sinon le site est inchangé.
- **Serveur** : photo lue en MÉMOIRE (aucun fichier écrit, `store: false` côté OpenAI) → 3 à 6 mots-clés français (type de produit
  d'abord, puis catégorie, couleur, matière…) → `searchByKeywords()` (`src/server/catalogue/queries.ts`) : produits visibles
  correspondant à au moins un mot-clé (nom, marque, référence, description, catégorie), triés par pertinence (le 1er mot-clé pèse 3 fois plus).
- **Protections** : 5 Mo max (Content-Length exigé), vrai format JPEG/PNG/WebP vérifié par sharp, 8 recherches par IP et par 10 min,
  plafond mensuel `AI_MONTHLY_BUDGET_USD` (chaque appel est suivi dans `ai_generations`, ≈ 0,0001 $), messages d'erreur neutres pour le visiteur
  (le détail est dans le journal du serveur).
