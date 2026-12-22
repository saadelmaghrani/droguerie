# Site public

Pages (groupe de routes `src/app/(site)/`, mobile d'abord) :

| Adresse | Contenu |
|---|---|
| `/` | Bannière + recherche, catégories (tuiles), produits plus vendus (produits cochés « Plus vendus »), nouveautés (chaque section activable dans Paramètres › Page d'accueil), contact WhatsApp |
| `/produits?q=…&page=…` | Catalogue : recherche, pastilles de catégories (défilantes sur mobile), grille 2 → 3 → 4 colonnes, 24 par page |
| `/categories/<adresse>?q=…` | Même catalogue limité à une catégorie (recherche comprise) |
| `/produits/<adresse>` | Fiche produit : galerie, nom, marque, référence, prix **seulement s'il est affiché** (sinon « Prix sur demande »), description, bouton WhatsApp, produits de la même catégorie |
| `/sitemap.xml`, `/robots.txt` | Référencement : pages visibles uniquement ; `/admin` interdit aux moteurs |

En-tête (logo, recherche, bouton Catalogue, menu ☰ des catégories sur mobile) et pied de page
(adresse avec lien Google Maps, coordonnées, catégories, horaires d'ouverture, WhatsApp, réseaux) : `src/components/site/`. Un champ vide dans les Paramètres
masque le bloc correspondant. Couleur principale des Paramètres : variables CSS `--brand` /
`--brand-foreground` (texte lisible calculé).

**Recherche de l'en-tête** (`header-search.tsx`) : **repliée par défaut** (bouton 🔍 à côté de
« Catalogue »). Au clic, le champ « Rechercher un produit… » s'ouvre avec le curseur dedans (dans la barre sur
ordinateur, sous la barre sur mobile). Fermeture : **Échap**, bouton **✕**, **clic à l'extérieur si le champ est
vide**, changement de page ou recherche lancée. La recherche reste un formulaire GET vers `/produits?q=…`.

## Règle de visibilité

Produit visible ⇔ **Publié** ET **catégorie visible**. Appliquée dans chaque requête de
`src/server/catalogue/queries.ts` : accueil, catalogue, recherche, menus, et adresse directe
(catégorie masquée ou vide → page introuvable). Les catégories sans produit visible ne sont pas listées.

## Recherche

Même moteur que l'admin (plein texte français sans accents, fautes de frappe sur le nom, début de
référence), limité aux produits visibles. Exemples testés : « peintur », « eponge », « detergant ».

## Cache

- Lectures publiques : `"use cache"` + `cacheTag("catalogue")` + `cacheLife("max")`.
- Toute action d'administration qui modifie le catalogue appelle `invalidateCatalogue()`
  (`src/server/catalogue/cache.ts`, `updateTag`) : le site est à jour immédiatement.
- `connection()` dans les pages : rendu à la demande, jamais pendant `next build`
  (la base n'est pas accessible lors de la construction de l'image Docker).
- ⚠️ Une modification faite **directement en base** (SQL, Prisma Studio) n'apparaît sur le site qu'après
  la prochaine modification dans l'admin ou un redémarrage.

## Images

Balises `<img>` avec `srcset` des tailles déjà générées (320 / 800 / 1600) : le téléphone charge la
petite image. Chargement différé hors écran.

## Fiche produit et WhatsApp

- Composant partagé avec l'aperçu admin : `src/components/catalogue/product-detail.tsx`.
- Bouton « Demander le prix sur WhatsApp » : numéro de la **catégorie** s'il est actif, sinon le numéro
  **par défaut**. Message prérempli : nom (+ référence) + **lien de la fiche** (si `SITE_URL` est renseignée),
  pour que le vendeur identifie le produit exact.
- Mobile : barre WhatsApp **fixée en bas de l'écran**, visible dès l'ouverture de la fiche. Elle porte
  `data-mobile-action-bar` : le pied de page (`data-site-footer`) reçoit alors en bas la hauteur de la barre
  (`globals.css`), pour que la fin de page ne soit jamais masquée.
- Brouillon, produit masqué, catégorie masquée, adresse inconnue → « Page introuvable » (avec en-tête,
  balise `noindex`) ; adresse ne correspondant à aucune page → 404.

## Référencement (SEO de base)

- Titre « Produit · Magasin », description (≈ 155 caractères), adresse canonique, image de partage
  (Facebook, WhatsApp…) : `generateMetadata` de chaque page.
- `SITE_URL` (`.env`) : adresse publique du site, indispensable en production pour les liens absolus
  (aperçus de partage, sitemap, lien dans le message WhatsApp).

## Produit sans photo

Image par défaut (`src/components/catalogue/product-placeholder.tsx`) : pictogramme de la catégorie sur un
fond teinté de la couleur du site, libellé « Photo à venir ». Concerne uniquement les produits publiés
avant la règle « photo obligatoire » (voir `docs/products.md`).

## Meta (Facebook) Pixel

Configuré dans **Admin → Paramètres → Publicité Meta** : interrupteur général + **liste de Pixels** (10 au plus) :
identifiant (chiffres, copié depuis le Gestionnaire d'événements Meta), libellé facultatif (40 caractères), actif /
inactif. Colonnes `meta_pixel_enabled` (interrupteur) et `meta_pixels` (JSON `[{ id, label, active }]`) de
`store_settings`. L'ancien identifiant unique (`meta_pixel_id`) a été repris dans la liste par la migration
`meta_pixels_list`, puis la colonne supprimée.

- Validation (navigateur ET serveur, `validatePixelList`) : identifiant obligatoire et valide par ligne, pas de
  doublon, libellé ≤ 40 ; interrupteur activé sans aucun Pixel actif → refusé. Lecture de la base tolérante
  (`normalizePixelList` : une entrée mal formée est ignorée, le site ne tombe jamais).
- Chargé **uniquement** sur le site public (`app/(site)/layout.tsx`), jamais dans `/admin`, et seulement si
  l'interrupteur est activé et qu'au moins un Pixel actif est valide (`activePixelIds`). Sinon : aucun script.
- **Plusieurs Pixels** : `fbevents.js` ajouté **une seule fois** ; chaque Pixel actif initialisé **une seule fois**
  (`fbq("set", "autoConfig", false, id)` puis `fbq("init", id)`) ; chaque `fbq("track", …)` est envoyé par Meta à
  **tous** les Pixels initialisés (une requête `/tr` par Pixel). Un Pixel inactif n'est jamais initialisé.
- Événements (`src/components/site/meta-pixel.tsx`) :
  - `PageView` : à l'arrivée (envoyé par le site), puis à **chaque changement d'adresse sans rechargement** —
    y compris retour arrière, recherche, filtres et pagination — envoyé par le script de Meta lui-même (il surveille
    `history.pushState` / `replaceState`). ⚠️ Ne pas remettre `fbq.disablePushState = true` : `fbevents.js` ignore
    un 2e `PageView` manuel pour un même Pixel tant qu'il n'a pas vu le changement de page (vérifié dans le script
    et en navigateur : les navigations internes n'étaient alors jamais envoyées).
  - `ViewContent` (fiche produit : `content_ids`, `content_name`, `content_category`, `content_type`).
  - **`Lead`** au clic sur un lien `wa.me` (fiche, barre mobile, accueil, pied de page, page commande) :
    `method: "whatsapp"`, `page`, plus `content_ids` / `content_name` / `content_category` / `content_type: "product"`
    quand le clic a lieu sur la fiche du produit. **Un seul événement par clic** : `eventID` unique (`lead-<uuid>`,
    identique pour tous les Pixels), un même clic n'est jamais compté deux fois, et le même lien est ignoré pendant
    1 s (double clic). Règles testées : `whatsappLeadParams`, `shouldTrackLead`, `pixelEventId`.
- Non concerné par `DEMO_CLIENT_STAGE` (qui masque seulement la carte « Publicité Meta » des Paramètres).
- Collecte automatique de Meta désactivée (`autoConfig` à false), « Ne pas me suivre » (DNT/GPC) respecté.
- ⚠️ Contrairement à nos statistiques, le Pixel dépose des cookies Meta (`_fbp`) et envoie des données à Meta :
  vérifier les obligations (loi 09-08 / CNDP) et prévoir une mention dans la politique de confidentialité.

## Bandeau d'annonce

Bande en haut du site (au-dessus de l'en-tête), gérée dans **Paramètres › Bandeau d'annonce** : messages (texte ≤ 140 caractères,
lien facultatif — adresse du site `/…` ou `https://…` seulement), actif / inactif, ordre (↑ ↓), couleur du fond et du texte
(libres ; si vide : couleur du site — aucune couleur imposée), défilement automatique (manuel, 3, 5, 8 ou 12 s). Flèches < > dès qu'il y a 2 messages ; pause au
survol ; pas d'animation si le visiteur a demandé « réduire les animations ». Aucun message actif → bandeau absent.

- Données : table `announcements` + 3 colonnes de `store_settings` (migration additive, valeurs par défaut).
- Enregistrement : action serveur `saveAnnouncementsAction` (admin obligatoire, validation, une transaction, puis `invalidateCatalogue()`).
- Lecture publique : `getPublicAnnouncements()` (cache du catalogue) dans le layout ; `GET /api/announcements` expose la même chose (cache 60 s).
