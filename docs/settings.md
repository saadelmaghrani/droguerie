# Paramètres du magasin

Page d'administration : `/admin/parametres`. Une seule ligne en base (`store_settings`, `id = 1`).
**Un champ laissé vide est enregistré `NULL` et le bloc correspondant est masqué sur le site.**

## Présentation de la page

- **Une carte par section**, en grille de 2 colonnes (1 sur mobile) : titre, badge « À remplacer » si un texte
  de démonstration `[À REMPLACER]` y reste (anciennes bases ; le seed actuel n'en écrit plus), description, **résumé de la configuration enregistrée**, puis un
  bouton d'action (« Modifier l'identité », « Configurer l'assistant IA »…). Aucun champ n'est ouvert d'avance.
- Le bouton ouvre une **fenêtre modale centrée** (512 px max, hauteur selon le contenu, 85 % de l'écran au plus)
  avec les seuls champs de la section : **Enregistrer** (fenêtre fermée, résumé à jour), **Annuler** / Échap / ×
  (saisie abandonnée). Une erreur de saisie s'affiche dans la fenêtre, qui reste ouverte.
- Lien direct : `/admin/parametres#ia` ouvre la fenêtre de l'Assistant IA (utilisé par la page Nouveau produit).
- Composants : `_components/settings-row.tsx` (carte + fenêtre), `settings-form.tsx` (sections du magasin),
  `ai-settings-card.tsx` (Assistant IA, composant serveur).

## Enregistrement : uniquement avec « Enregistrer »

Rien n'est appliqué au changement ou à la sélection : chaque fenêtre garde un **brouillon** (champs, logo ou image
de bannière choisis ou retirés) ; « Enregistrer » s'active dès qu'il diffère de la configuration enregistrée.
- Bannière : `src/lib/hero-images.ts` (brouillon, vérification, rotation) ; images réduites à 2400 px dans le
  navigateur avant l'envoi (3 images tiennent dans une requête ; au-delà de 11 Mo de fichiers : message, rien n'est
  envoyé). Colonne `hero_image_keys` (tableau ordonné ; contrainte `CHECK` en base : 3 au plus).
- **Transaction** (`updateStoreSettings`) : ligne verrouillée (`SELECT … FOR UPDATE`), images réutilisées encore
  présentes (sinon : « modifiée entre-temps, rechargez »), puis écriture de tous les champs. Toute erreur annule
  l'ensemble ; les fichiers créés pour cet enregistrement sont alors supprimés. Les fichiers devenus inutiles ne
  sont supprimés qu'**après** la validation.
- Logo / image : aperçu local du fichier choisi et mention « appliquée au clic sur « Enregistrer » » ; le fichier
  part avec les autres champs (`src/lib/store-image-draft.ts`) et est traité par `saveStoreSettings`
  (`src/server/settings/store-images.ts`) : champs validés d'abord, puis images ; une erreur → **rien** n'est
  enregistré (message sous le champ ou sous l'image), aucun fichier orphelin ; anciens fichiers supprimés après
  l'écriture en base.
- « Annuler », la croix ou Échap : brouillon abandonné, rien n'est envoyé.
- Exception : la fenêtre Assistant IA (interrupteur, clé API) a ses propres actions, hors de ce formulaire.

## Champs et validation

| Section | Champ | Règle |
|---|---|---|
| Assistant IA | Activer l'assistant, clé API OpenAI | Voir [ai.md](ai.md) — enregistrés immédiatement, hors du formulaire |
| Identité | Nom du magasin | Obligatoire, 2 à 60 caractères |
| | Couleur principale | `#RRGGBB` ; texte des boutons blanc ou foncé calculé automatiquement (contraste WCAG, `src/lib/color.ts`) |
| | Logo | PNG, JPEG, WebP ou SVG ; **appliqué au clic sur « Enregistrer »** comme les autres champs (voir ci-dessous et [images.md](images.md)) |
| | Favicon (icône de l'onglet) | Image carrée PNG, JPEG, WebP ou SVG (512 × 512 conseillé ; pas de `.ico`) ; aperçu d'onglet ; appliqué au clic sur « Enregistrer », **sans rebuild**. Retiré → icône par défaut. Voir « Favicon » ci-dessous |
| Bannière | Titre / sous-titre / texte du bouton | 80 / 200 / 30 caractères |
| | Images de la bannière | **1 à 3 images ordonnées** (ajout, retrait, ordre) ; affichées à tour de rôle en fondu (CSS, 6 s chacune ; une seule : fixe ; « réduire les animations » : la 1re seulement). Appliquées au clic sur « Enregistrer » |
| Informations pratiques | Téléphone | Même conversion que WhatsApp (`src/lib/phone.ts`) ; affiché dans le pied de page |
| | Email | Format email ; affiché dans le pied de page |
| | Adresse du magasin | Texte libre, 4 lignes et 200 caractères au plus (lignes vides retirées) ; affichée dans le pied de page avec une icône 📍 (`src/lib/store-address.ts`, testé) |
| | Lien Google Maps | Facultatif ; https (ajouté si absent) et domaines Google Maps uniquement (`maps.app.goo.gl`, `goo.gl/maps`, `google.*/maps`, `maps.google.*`) — `parseMapsUrl()` (`src/lib/external-links.ts`, testé). Rend l'adresse cliquable (nouvel onglet) ; sans adresse : lien « Voir sur Google Maps ». Colonne `maps_url` (migration `store_maps_url`) |
| | Horaires d'ouverture | Texte libre, une ligne par plage (« Samedi : 9h00 – 13h00 »), 300 caractères et 7 lignes au plus ; lignes vides retirées. Bloc « Horaires d'ouverture » du pied de page (jour à gauche, heures à droite ; masqué si vide). `src/lib/opening-hours.ts` (testé) |
| Réseaux sociaux | Facebook, Instagram, TikTok | Facultatifs ; https + domaine du réseau obligatoires ; icône dans le pied de page |
| Référencement Google | Titre / description | 70 / 160 caractères (limites d'affichage Google) |
| Publicité Meta | Interrupteur + liste de Pixels (identifiant, libellé facultatif, actif/inactif ; 10 au plus) | Chiffres uniquement, sans doublon ; chargés seulement sur le site public |
| Page d'accueil | « Catégories », « Produits plus vendus », « Nouveautés » | Interrupteur par section (activées par défaut ; masquée aussi si vide) **et ordre d'affichage** : positions 1-2-3, boutons Monter / Descendre. `store_settings.home_sections_order` (défaut : catégories, mis en avant, nouveautés), toujours nettoyé et complété par `normalizeHomeOrder()` (`src/lib/home-sections.ts`, testé) |

### Champs retirés (données conservées)

Plus affichés sur le site, donc retirés de l'admin le 26/11/2026 : **Présentation** (`about_text`),
**Carte Google Maps** intégrée (`maps_embed_url`). L'**Adresse** (`address`) et les **Horaires** (`opening_hours`) ont été
réintroduits le 29/11/2026 (Informations pratiques → pied de page), avec un lien Google Maps cliquable (`maps_url`).
Les colonnes restent en base et **ne sont jamais réécrites** par l'enregistrement des Paramètres (aucune perte) ;
elles pourront être supprimées par une migration une fois la décision prise. Le seed ne les remplit plus.

## Sécurité

- On ne stocke **jamais** de HTML fourni par l'admin.
- Les liens sociaux sont vérifiés (domaine exact ou sous-domaine : `facebook.com.evil.com` est refusé),
  `src/lib/external-links.ts`.
- L'action `saveStoreSettings` appelle `requireAdmin()` en premier (testé par appel direct).

## Point technique : un formulaire, plusieurs fenêtres

Toutes les sections du magasin partagent **une seule** action (`saveStoreSettings`). À l'enregistrement d'une
fenêtre, l'état complet du formulaire est envoyé (`submitWithoutReset(formAction, prepare)`, `src/lib/forms.ts`) :
les autres sections repartent avec leur valeur enregistrée, inchangée. Fermer ou annuler une fenêtre remet
l'état sur la configuration enregistrée.

`onSubmit={submitWithoutReset(…)}` et non `action={formAction}` : avec `action`, React 19 réinitialise le
formulaire après l'envoi et les interrupteurs Radix revenaient à leur valeur de départ (bug constaté, couvert
par des tests de non-régression).

- **Meta Pixel** : voir [site.md](site.md#meta-facebook-pixel).

## Favicon

Choisi dans **Identité › Favicon** (aucune modification du code ni rebuild). À l'enregistrement, 3 PNG carrés à fond
transparent sont générés : 32 (onglet), 180 (écran d'accueil iPhone), 512 (Android, écrans haute densité) —
`settings/favicon/<clé>-<taille>.png`, colonne `store_settings.favicon_key`.

| Où | Ce qui est servi |
|---|---|
| Balises `<link rel="icon">` / `apple-touch-icon` du site et de l'admin (`src/lib/favicon.ts`) | Adresses des PNG : **la clé change à chaque envoi**, donc la nouvelle icône s'affiche dès la page suivante (aucun cache à vider) |
| `/favicon.ico` (`src/app/favicon.ico/route.ts`, demandes directes) | PNG 32 du favicon enregistré, sinon l'icône par défaut (`src/server/media/default-favicon.ts`) ; cache 5 min + ETag **tiré du contenu**. Les pages appellent `/favicon.ico?v=<empreinte>` : si l'icône par défaut change, nouvelle adresse → le navigateur ne garde pas l'ancienne |

L'ancien fichier `src/app/favicon.ico` a été remplacé par cette route : un fichier à cet endroit serait prioritaire sur
les icônes des Paramètres (règle de Next.js). Sans favicon choisi : icône par défaut, la lettre **« A »** seule,
centrée, gris très foncé sur fond transparent (`.ico` 16 / 32 / 48 px).
Un navigateur garde parfois l'ancienne icône d'un onglet déjà ouvert : recharger la page suffit.

