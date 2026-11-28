# Site public

Pages (groupe de routes `src/app/(site)/`, mobile d'abord) :

| Adresse | Contenu |
|---|---|
| `/` | Bannière + recherche, catégories (tuiles), produits mis en avant, nouveautés (chaque section activable dans Paramètres › Page d'accueil), contact WhatsApp |
| `/produits?q=…&page=…` | Catalogue : recherche, pastilles de catégories (défilantes sur mobile), grille 2 → 3 → 4 colonnes, 24 par page |
| `/categories/<adresse>?q=…` | Même catalogue limité à une catégorie (recherche comprise) |
| `/produits/<adresse>` | Fiche produit : galerie, nom, marque, référence, prix **seulement s'il est affiché** (sinon « Prix sur demande »), description, bouton WhatsApp, produits de la même catégorie |
| `/sitemap.xml`, `/robots.txt` | Référencement : pages visibles uniquement ; `/admin` interdit aux moteurs |

En-tête (logo, recherche, bouton Catalogue, menu ☰ des catégories sur mobile) et pied de page
(coordonnées, catégories, WhatsApp, réseaux) : `src/components/site/`. Un champ vide dans les Paramètres
masque le bloc correspondant. Couleur principale des Paramètres : variables CSS `--brand` /
`--brand-foreground` (texte lisible calculé).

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
- Mobile : barre WhatsApp **fixée en bas de l'écran**, visible dès l'ouverture de la fiche.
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

Configuré dans **Admin → Paramètres → Publicité Meta** : interrupteur + identifiant (chiffres, copié depuis le
Gestionnaire d'événements Meta). Colonnes `meta_pixel_enabled` / `meta_pixel_id` de `store_settings`.

- Chargé **uniquement** sur le site public (`app/(site)/layout.tsx`), jamais dans `/admin`, et seulement si
  activé **et** valide (`activePixelId`, `src/lib/meta-pixel.ts`). Sinon : aucun script, aucune erreur.
- Événements (`src/components/site/meta-pixel.tsx`) : `PageView` (arrivée + chaque navigation interne),
  `ViewContent` (fiche produit : `content_ids`, `content_name`, `content_category`), et **`Lead`** au clic sur
  un lien `wa.me` (fiche, barre mobile, accueil, pied de page, page commande) : `method: "whatsapp"`, `page`, plus
  `content_ids` / `content_name` / `content_category` / `content_type: "product"` quand le clic a lieu sur la fiche
  du produit. **Un seul événement par clic** (plus de `Contact`) : `eventID` unique (`lead-<uuid>`), un même clic
  n'est jamais compté deux fois, et le même lien est ignoré pendant 1 s (double clic). Règles testées :
  `whatsappLeadParams`, `shouldTrackLead`, `pixelEventId` (`src/lib/meta-pixel.ts`).
- `PageView` : 1 par changement de chemin (recherche, filtres et pagination `?…` n'en envoient pas).
- Non concerné par `DEMO_CLIENT_STAGE` (qui masque seulement la carte « Pixel Meta » des Paramètres).
- Collecte automatique de Meta désactivée (`autoConfig` à false), « Ne pas me suivre » (DNT/GPC) respecté.
- ⚠️ Contrairement à nos statistiques, le Pixel dépose des cookies Meta (`_fbp`) et envoie des données à Meta :
  vérifier les obligations (loi 09-08 / CNDP) et prévoir une mention dans la politique de confidentialité.
