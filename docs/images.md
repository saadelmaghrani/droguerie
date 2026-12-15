# Images (photos produits, logo, favicon, bannière)

## Parcours d'une image

```
Navigateur ── vérifie taille (8 Mo) et type ──► action serveur (requireAdmin() d'abord)
                                                  │
                    src/server/media/images.ts ◄──┘
                    1. lit l'EN-TÊTE : vrai format (pas l'extension), dimensions
                    2. refuse : SVG (sauf logo), non-image, < 200 px (logo : < 32 px), > 50 millions de pixels
                    3. redresse selon l'orientation EXIF (photos de téléphone)
                    4. génère les tailles en WebP, SANS aucune métadonnée (ni EXIF, ni GPS)
                                                  │
                    src/server/media/storage.ts ◄─┘  dossier UPLOAD_DIR (défaut ./storage/uploads)
                                                  │
Navigateur ◄── GET /media/<clé>-<taille>.webp ────┘  cache 1 an (immutable), nosniff
```

| Usage | Tailles générées | Fichiers |
|---|---|---|
| Photo produit | 320 (vignette), 800 (catalogue), 1600 (fiche) + original ≤ 2400 (pour l'IA) | `products/<id-produit>/<clé>-<taille>.webp` |
| Logo (PNG, JPEG, WebP ou SVG ; 32 px minimum) | 128, 256, 512 (transparence conservée) | `settings/logo/<clé>-<taille>.webp` |
| Bannière (1 à 3 images) | 800, 1600, 2400 | `settings/hero/<clé>-<taille>.webp` |
| Favicon (PNG, JPEG, WebP ou SVG ; 32 px minimum) | 32, 180, 512 — **PNG carrés**, fond transparent, image centrée | `settings/favicon/<clé>-<taille>.png` |

La clé est aléatoire (128 bits) et **jamais réutilisée** : un fichier ne change jamais, d'où le cache d'un an.
Remplacer une image crée une nouvelle clé et supprime les anciens fichiers.

**Quand est-ce enregistré ?**
- Logo, favicon, bannière (Paramètres) et image de catégorie : **uniquement au clic sur « Enregistrer »** (brouillon jusque-là).
- Section « Photos » de la fiche d'un produit **existant** : chaque action est **immédiate** (bouton dédié, message de
  confirmation) — Ajouter une photo, Remplacer, ← →, Définir comme principale, Revenir à la photo d'origine, Supprimer
  (avec confirmation), montages. Exception : les **rotations** restent en attente jusqu'à « Enregistrer ».
- Nouveau produit : rien n'est envoyé avant « Créer le produit ».
- Chaque écriture vérifie que la photo n'a pas changé entre la lecture et l'enregistrement (autre onglet, double
  clic) : sinon « La photo a été modifiée entre-temps », sans fichier orphelin ni photo cassée.

## Logo

- Formats : PNG, JPEG, WebP ou **SVG**. Le SVG est contrôlé (`src/lib/svg-logo.ts` : script, entités, liens et
  `url(…)` externes, `@import` refusés), puis **converti en image** (rendu à 1024 px, transparence conservée) :
  aucun SVG n'est jamais enregistré ni servi.
- 32 px minimum par côté (un logo est souvent petit et allongé, ex. 180 × 60).
- Marges transparentes ou blanches retirées automatiquement ; un logo sur aplat de couleur est gardé entier.
- Erreurs toujours affichées (message) : format, taille, fichier illisible, dossier d'images non accessible
  en écriture (`UPLOAD_DIR`), disque plein.

## Photos produit

- 3 emplacements : **0 = principale** (catalogue, vignette), 1 et 2 = secondaires.
- Ajout au premier emplacement libre ; maximum vérifié avant traitement + contrainte en base.
- Réorganisation par **échange du contenu** de deux emplacements (la base interdit les positions hors 0–2).
- Suppression : les emplacements suivants sont décalés (la principale existe toujours si une photo reste).
- Supprimer un produit supprime ses fichiers images du disque.
- Nouvelle fiche : les photos peuvent être choisies avant la création. Elles restent dans le navigateur
  (`pending-images.tsx`), puis sont envoyées une par une juste après « Créer le produit », dans l'ordre
  choisi (la 1re devient la principale). Une photo refusée n'empêche pas la création : un message
  l'indique et elle peut être ajoutée ensuite depuis la fiche.

## Sécurité

| Risque | Protection |
|---|---|
| Fichier déguisé (HTML renommé en .jpg) | Format détecté sur le contenu, pas sur l'extension |
| SVG | Refusé, sauf logo et favicon : contrôlé puis converti (WebP / PNG, jamais servi en SVG) |
| « Bombe » de décompression | Plus de 50 millions de pixels refusés avant décodage |
| Fuite de la position GPS du téléphone | Aucune métadonnée écrite en sortie |
| Lecture de fichiers hors du dossier (`../../.env`) | Route `/media` : liste blanche stricte des noms + vérification du chemin dans `storage.ts` |
| Envoi par une personne non connectée | Toutes les actions commencent par `requireAdmin()` |
| Fichiers énormes | 8 Mo par fichier (navigateur + serveur) ; requête de 12 Mo au plus (`bodySizeLimit` et `proxyClientMaxBodySize` dans `next.config.ts` : photo principale + photos de référence de « Générer avec l'IA ») ; Caddy : 13 Mo |

## Limites connues

- **HEIC (iPhone)** non pris en charge par la version de sharp utilisée : message clair invitant à
  envoyer en JPEG. En pratique, Safari sur iPhone convertit généralement en JPEG lors de l'envoi.
- Pas de barre de progression pendant l'envoi (indicateur « Envoi et traitement… »).

## Production

- `UPLOAD_DIR` doit pointer vers un **volume Docker** persistant et **sauvegardé** (avec la base).
- Optimisation possible : Caddy sert directement `UPLOAD_DIR` sous `/media` (la route Next.js reste
  la référence fonctionnelle).

## Section « Photos » de l'admin : mode MANUEL

Les photos ajoutées ou remplacées dans la section « Photos » (création et fiche produit) sont enregistrées
**telles qu'envoyées** : redressées selon l'EXIF, métadonnées (GPS) retirées, déclinées en WebP — aucun
détourage, aucun fond blanc, aucune IA (`image-actions.ts` → `processImage`). 3 photos maximum ; la 1re est la
principale (« Définir comme principale », flèches, remplacer, supprimer). Le fond blanc et les photos IA restent
disponibles uniquement via la carte « Générer avec l'IA » de la page « Nouveau produit ».

### Montages avec le produit d'origine (gratuits)

Bouton compact **« Créer un montage · Gratuit »** juste sous les photos (`montage-tool.tsx`), dans les 3 cas :
création manuelle, proposition « Générer avec l'IA », fiche d'un produit existant. Il ouvre une **fenêtre** (photo de
départ, décors, « Créer ») : rien n'occupe de place fixe sur la page ; fenêtre refermée après la création, Échap
ignoré pendant le montage. Bouton inactif sans photo. Séparé de l'IA : rien n'est redessiné, aucun appel OpenAI,
aucun coût.

- L'admin choisit la **photo de départ** (n'importe quelle photo du formulaire, rotation en attente comprise) et les
  **décors** : « Studio dégradé avec reflet », « Sur une table en bois clair » (`src/lib/montages.ts`, testé).
- Le serveur (`createProductMontages` → `src/server/products/montage.ts`, testé) vérifie le vrai format, détoure le
  produit (ISNet, local) et le pose à l'échelle 1:1 sur un décor **dessiné par le code** (`composeMontage`,
  `studio-cutout.ts` : pixels du produit identiques). Un seul exemplaire gardé, sauf lot / pack (nom saisi).
  **Rien n'est écrit sur le disque** : les montages (WebP 2400 px max) reviennent au navigateur.
- Les montages rejoignent les photos comme une photo ajoutée à la main : aperçu en grand, rotation en attente,
  téléchargement `<slug>-<n>.webp`, ordre, retrait. **Création** : envoyés après « Créer le produit » (avec leur
  rotation). **Modification** : ajoutés tout de suite au 1er emplacement libre, comme « Ajouter une photo ».
  Jamais plus de montages que d'emplacements libres (3 photos par produit). En base : `source = AI_STUDIO` (produit
  d'origine, fond remplacé), comme le fond blanc automatique.
- Détourage absent (`npm run ai:model`) ou aucun produit net : message clair, aucune photo ajoutée.

### Rotation, aperçu en grand, téléchargement

- **Pivoter à gauche / à droite (90°)** : la rotation est d'abord un **état du formulaire** (`src/lib/image-rotation.ts`,
  testé) : l'aperçu pivote tout de suite (CSS), un badge « 90° · à enregistrer » et la barre « Modifications non
  enregistrées (rotation de photo) » le signalent. **Rien n'est écrit sur le disque ni en base avant l'enregistrement** :
  quitter la page sans enregistrer ne change ni les fichiers ni le site public.
  - **Création** : les photos restent dans le navigateur ; la rotation est envoyée avec chaque photo après « Créer le
    produit » et appliquée par `processImage(…, rotation)` (après le redressement EXIF), en une seule fois.
  - **Création avec l'IA** (photos proposées, `draft-photos.tsx`) : mêmes contrôles sur chaque photo générée
    (rotation, aperçu en grand pour vérifier le texte et le logo, téléchargement `<slug>-<n>.webp`). Les fichiers
    du brouillon ne sont pas modifiés ; la rotation part avec le choix (`DraftChoice.rotations`) et
    `attachDraftToProduct` l'applique juste après avoir rattaché les photos au produit créé (la photo d'origine
    gardée en sauvegarde est pivotée avec elle). Photos ajoutées à la main : comme ci-dessus.
  - **Modification** : « Enregistrer » envoie `imageRotations` (`{ "<clé de stockage>": 90 | 180 | 270 }`) à
    `saveProduct`, qui applique `applyPendingRotations` après la mise à jour du produit. La rotation vise le FICHIER
    (clé de stockage), pas l'emplacement : une photo déplacée entre-temps garde sa rotation ; une photo remplacée ou
    supprimée la perd. Côté fichiers : `rotateStoredImage` → `renderRotatedVariants` (`src/server/media/images.ts`,
    testé) pivote la version conservée la plus grande (`-orig`, 2400 px) et régénère toutes les tailles (320 / 800 /
    1600 / orig) en WebP sans métadonnées, sous une **nouvelle clé** (cache « immutable ») ; anciens fichiers
    supprimés, largeur / hauteur inversées en base.
- **Cohérence avec « Revenir à la photo d'origine »** : si une photo d'origine est conservée
  (`original_storage_key`, fond blanc automatique), elle est pivotée en même temps — le retour à l'origine rend
  une photo dans le même sens. Mise à jour seulement si la photo n'a pas changé entre-temps (double clic, autre
  onglet) ; sinon les nouveaux fichiers sont supprimés et un message invite à réessayer.
- **Aperçu en grand** : clic sur la photo (jamais de remplacement involontaire) ou bouton loupe → fenêtre avec la
  version 2400 px (ou la photo choisie, à la création), fermeture par × ou Échap. Rotation en attente : l'image est
  pivotée dans le navigateur (canvas, `photo-preview.tsx`) pour l'aperçu.
- **Télécharger** : la version affichée (rotation en attente comprise, rendue dans le navigateur), nommée
  `<slug-du-produit>-<n° de photo>.webp` (`productImageFileName`, `src/lib/media.ts`, testé ; à la création, le slug
  en cours de saisie et l'extension du fichier choisi s'il n'est pas pivoté).

## Photo « studio » (fond blanc) — import de démonstration et carte IA

Le script `import:demo` passe par `processProductPhoto` (`src/server/products/studio-photo.ts`) ; la carte
« Générer avec l'IA » utilise les mêmes fonctions de `studio-cutout.ts` :

1. **Détourage local** : modèle ISNet (`npm run ai:model`, ≈ 170 Mo, gratuit, sur le serveur, ~3 s/photo).
   Le fond d'origine (établi, table, chantier, sol, logos/filigranes) est supprimé.
2. **Redressement prudent** (`straightenAngle`) : seulement un objet nettement allongé (rapport ≥ 3) penché
   de 2 à 12°. Une forme complexe ou un outil posé en diagonale exprès n'est pas tourné.
3. **Cadrage** (`composeWhite`) : carré, fond blanc pur `#FFFFFF`, produit centré occupant 76 % du côté
   (**12 % de marge**), ombre de contact douce ; canevas d'au moins 600 px (petit produit agrandi).
4. **Enregistrement** : WebP 320 / 800 / 1600 (`source = AI_STUDIO`), photo d'origine conservée
   (`original_storage_key`) → bouton « Revenir à la photo d'origine » dans l'admin.

**Repli** (photo gardée telle quelle, message à l'admin) : modèle absent, aucun produit net, ou contour
trop incertain (> 35 % : affiche publicitaire, visuel graphique, objet transparent) — `uncertainRatio`.

Limite : pas de correction de **perspective** (photo prise en plongée) : un modèle 2D ne peut pas
« redresser » un objet en 3D sans le redessiner, ce qui trahirait le produit.

### Un seul article mis en avant

- **Lot / pack ?** `isMultiPack(nom, notes)` (`src/lib/multi-pack.ts`) : lot, pack, kit, jeu, set, coffret,
  assortiment, paire, boîte de…, x10, 19pcs, 10 pièces (pas les dimensions « 5 m x 19 mm »).
- **Copies séparées** (local, fidèle au pixel) : `isolateMainCopy` — ≥ 3 silhouettes de même taille et forme →
  seul l'exemplaire principal (le plus grand, puis le plus central) est gardé. 2 silhouettes = souvent une paire :
  gardées. Ignoré pour un lot / pack.
- **Fragments fantômes** : `dropGhostFragments` retire les morceaux détachés, pâles et petits (bout d'enseigne,
  reflet) ; un accessoire net et opaque est conservé.
- **Copies qui se chevauchent** (présentoir, pinces suspendues) : une seule silhouette, impossible à séparer sans
  redessiner. Le détourage local fait souvent ressortir l'article de devant ; pour les photos générées par l'IA,
  la consigne `SINGLE_ITEM_RULE` (`scenes-openai.ts`) impose UN exemplaire (sinon `PACK_RULE`).

## Pictogrammes de catégorie ajoutés par l'admin

Grille « Pictogramme » (fenêtre d'une catégorie) → **+ Ajouter** : nom (2 à 40 caractères) + fichier **SVG** (50 Ko max).
Le pictogramme rejoint **tout de suite** la bibliothèque commune à toutes les catégories (« Ajouter le pictogramme »),
indépendamment du bouton « Enregistrer » de la catégorie : « Annuler » ne le retire pas (le supprimer depuis la grille,
avec confirmation). Seul le **choix** du pictogramme de la catégorie attend « Enregistrer ».
Les pictogrammes intégrés (`src/lib/category-icons.tsx`, y compris les pictogrammes maison du code) ne changent pas.

- **Nettoyage strict** (`src/lib/svg-icon.ts`, testé) : le fichier reçu n'est jamais recopié ; il est lu avec une grammaire
  étroite puis **reconstruit** à partir d'une liste blanche (path, circle, rect, line, polyline, polygon, ellipse, g ;
  attributs de géométrie et de trait aux valeurs vérifiées). Refusés : script, `on…`, `href`, `foreignObject`, `use`,
  `image`, animations, texte, DOCTYPE / entités / CDATA, `url(…)` externes. Ignorés : title, defs, style, clip-path,
  attributs des éditeurs (Illustrator, Inkscape, Figma). Couleurs → noir (seule la forme compte) ; icône au trait en
  grille 24 → épaisseur des pictogrammes intégrés (1,75). Le résultat est ensuite rendu par sharp : un SVG qui ne
  dessine rien est refusé.
- **Stockage** : `UPLOAD_DIR/icons/<32 hex>.svg` (volume Docker « uploads », sauvegardé avec les photos) ; table
  `custom_icons` (clé `custom-<hex>`, libellé). La catégorie enregistre cette clé dans `categories.icon`.
- **Service** : `/media/icons/<hex>.svg`, `image/svg+xml` avec `Content-Security-Policy: default-src 'none'; sandbox` et
  `nosniff` (aucun script, même ouvert directement).
- **Affichage** (admin et site : menu mobile, pastilles, tuiles, image par défaut des produits sans photo) : même
  élément `<svg>` 24 × 24 que les icônes intégrées, le fichier servant de **masque** à un carré de la couleur du texte
  (`CategoryIcon`) → même taille, même couleur.
- **Suppression** (pictogramme sélectionné → « Supprimer ce pictogramme », confirmation avec le nombre de catégories
  concernées) : les catégories qui l'utilisaient reviennent sur « Automatique » dans la même transaction, puis le
  fichier est supprimé. Maximum 60 pictogrammes ajoutés ; noms uniques (y compris face aux intégrés).

## Détourage d'un emballage imprimé (silhouette pleine, 12/12/2026)

Le détourage local (ISNet, `studio-cutout.ts`) refuse une photo quand le contour est trop **incertain** (plus de 35 % de
la silhouette ni fond ni produit, `MAX_UNCERTAIN_RATIO`) — les photos détourées normalement montent au plus à 30 %.
Cas typique : une **boîte qui porte la photo imprimée de son produit** (le modèle « voit » le produit imprimé et doute du
carton). Dans ce seul cas, `solidSilhouette` remplit les trous de la silhouette et, si elle forme un **bloc compact**
(au moins 85 % de son rectangle englobant, `MIN_SOLID_FILL`), la rend **entièrement opaque**, bord adouci d'environ
1 px : la boîte est détourée entière, **pixels d'origine** (textes et logo intacts). Sinon (fond chargé, objet flou,
forme éparse) : refus, avec le message « Détourage automatique impossible sur cette photo (…) : votre photo d'origine
reste disponible ». Mesuré sur les photos du magasin : la boîte « Blender Jar » (55 % d'incertitude, silhouette remplie
à 89 %) est désormais détourée ; les 22 autres photos, inchangées.

## Bannière animée (GIF) d'un produit — SANS IA (15/12/2026)

Créée **à la demande**, bouton « Créer la bannière animée » de la section **Photos** de la fiche du produit
(`createProductBannerAction` → `rebuildProductBanner`, `src/server/media/product-banner.ts`, testé). **Aucun appel IA,
aucun coût.** « Générer avec l'IA » n'en crée plus (jusqu'au 15/12/2026, elle mélangeait la photo fond blanc et une photo
générée par l'IA).
- **Photos utilisées** : les photos **réelles** enregistrées du produit, 2 ou 3, dans l'ordre de la fiche ; les mises en
  scène générées par l'IA (`AI_GENERATED`) sont **exclues**. Le fond blanc (détourage local, pixels d'origine) et les
  montages comptent comme photos réelles. Moins de 2 photos réelles → bouton désactivé (message). Rotations en attente →
  enregistrer d'abord.
- **Contenu** : photos centrées (440 px) sur un bandeau blanc **960 × 480**, en boucle : vue tenue 1,8 s, **fondu au
  blanc** (jamais deux cadrages superposés), vue suivante. Sans texte.
- **Légère** : palette réduite, sans tramage, compression entre images ; au-delà de 900 Ko, nouvel essai à 64 couleurs.
- **Repli** : encodage GIF impossible → **bannière fixe en WebP** (1re vue).
- **Stockage sans base** : `products/<dossier des photos>/photos-banner.gif` (ou `.webp`), une seule par produit
  (recréer = remplacer) ; retrouvée depuis les clés des photos (`findProductBanner`, adresse `?v=<empreinte>` pour ne
  jamais servir l'ancienne depuis le cache), servie par `/media` (type exact, cache d'un jour), supprimée avec le produit.
- **Anciennes bannières « photo IA »** (`banner.gif`) : plus affichées ni servies par `/media` ; fichiers laissés en place
  (aucune donnée supprimée), effacés avec le produit (`removeProductBanners`).
- **Affichage** : aperçu + « Télécharger » (`<slug>.gif`) dans la section Photos. Pas affichée sur le site public.

