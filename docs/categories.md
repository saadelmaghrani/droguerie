# Catégories

Page d'administration : `/admin/categories`. Un seul niveau (pas de sous-catégories).

## Champs

| Champ | Règle |
|---|---|
| Nom | 2 à 60 caractères, unique **sans tenir compte des majuscules** |
| Adresse (slug) | `/categories/<slug>` : minuscules, chiffres, tirets ; unique ; 80 caractères max |
| Description | Facultative, 500 caractères max |
| Image | Facultative (`image_key`) : envoyée, **générée par l'IA** ou retirée ; appliquée au clic sur « Enregistrer ». Voir « Image de la catégorie » |
| Pictogramme | Icône affichée dans le menu mobile, les pastilles du catalogue et les tuiles de l'accueil. « Automatique » (par défaut) = suggérée d'après le nom (`src/lib/category-icons.tsx`, testé) ; sinon choisie parmi ~50 icônes de droguerie |
| Numéro WhatsApp | Un numéro précis, ou « numéro par défaut » (`whatsapp_number_id` = NULL) |
| Visible sur le site | Interrupteur (`is_active`) |
| Ordre | Boutons ↑ ↓ (`sort_order`, renuméroté 0, 1, 2… à chaque déplacement) |

## Règles métier

| Règle | Où |
|---|---|
| Adresse générée depuis le nom à la création ; **conservée** au renommage (avertissement si modifiée à la main) | Formulaire |
| Nouvelle catégorie placée en fin de liste | `createCategory` |
| Suppression **refusée** si la catégorie contient des produits | `deleteCategory` + base (`ON DELETE RESTRICT`) + menu grisé |
| Catégorie masquée → **elle et tous ses produits** disparaissent du site (listes, recherche, adresse directe) | `src/server/catalogue/queries.ts` (testé) |
| Numéro associé désactivé → le numéro par défaut est utilisé (avertissement affiché) | Résolution WhatsApp (voir `docs/whatsapp.md`) |

## Code

| Fichier | Rôle |
|---|---|
| `src/lib/slug.ts` | `slugify`, `isValidSlug` (testés par `slug.test.ts`) |
| `src/server/categories/service.ts` | Règles métier et accès base |
| `src/server/categories/actions.ts` | Actions serveur : `requireAdmin()` → zod → service → `refresh()` |
| `src/app/admin/(protected)/categories/` | Page, liste, formulaire, confirmation |

## Catégories créées automatiquement (IA)

Sur « Nouveau produit », l'IA peut proposer une nouvelle catégorie si aucune existante ne correspond ; elle est
créée à l'enregistrement du produit (fin de liste, visible, adresse unique) et se gère ensuite comme les autres.
Elle est créée **sans image** (aucune génération automatique) : à ajouter soi-même dans Catégories › Modifier
(envoi ou « Générer avec l'IA »). En attendant, la tuile de l'accueil montre la photo d'un de ses produits, sinon
le pictogramme.
Détails : `docs/ai.md` › « Catégorie automatique ».

## Image de la catégorie

Affichée sur les **tuiles de l'accueil** (cadre 4:3, plein cadre). La page catégorie n'affiche pas d'image : en-tête
texte seul (fil d'Ariane, nom, description) puis barre de recherche.
Repli, dans cet ordre : photo principale d'un produit de la catégorie (entière, fond blanc), sinon le **pictogramme**
(sur un fond teinté de la couleur du magasin). Fichiers WebP 320 / 800 (`srcset` + `sizes`), chargement différé
sauf les 4 premières tuiles quand la section est en haut de l'accueil.

Dans la fenêtre « Modifier / Nouvelle catégorie » (`category-image-field.tsx`) — **rien n'est appliqué avant
« Enregistrer »**, « Annuler » abandonne :
- **Choisir une image** (clic ou glisser-déposer), **Remplacer**, **Retirer l'image**, **Garder l'image actuelle** ;
- **Générer avec l'IA** (si l'assistant est activé et une clé configurée) : image **proposée** (badge « IA »,
  30 s à 1 min, ≈ 0,03 à 0,10 $), « Enregistrer » est désactivé pendant la génération. « Régénérer avec l'IA »
  ou un autre choix **supprime** la proposition précédente ; une proposition abandonnée (fenêtre fermée) est
  supprimée après 24 h.

**Style commun** (`src/server/ai/category-image-prompt.ts`, testé) : même consigne mot pour mot pour toutes les
catégories — nature morte studio de 3 à 5 produits représentatifs, fond clair neutre, lumière douce, format
paysage 1536 × 1024 (recadré en 4:3), **aucun texte, logo, marque ni emballage**, ni personne. Catégorie existante :
jusqu'à 3 photos de ses produits (publiés et mis en avant d'abord) sont jointes comme **références** (OpenAI
`images.edit`) et jusqu'à 8 noms de produits cités comme exemples ; nouvelle catégorie : nom + description seuls
(`images.generate`). Nom, description et exemples sont nettoyés et cités comme informations, jamais écrits dans l'image.

**Génération automatique** (`src/server/categories/image-ai.ts`, `auto-image.ts`) :
- nouvelle catégorie créée **sans image depuis la page Catégories** : image générée **après la réponse** (`after`),
  appliquée directement, site mis à jour ; message « Son image est en cours de génération » ;
- catégorie créée par l'IA avec un **nouveau produit** : **aucune** image générée (champ vide, à ajouter soi-même) ;
- catégories existantes sans image : `npm run categories:images` (`-- --dry-run` : liste seulement ;
  `-- --limit 1` : la première seulement, pour juger le rendu) ;
- jamais d'écrasement : une image choisie entre-temps est gardée (la générée est supprimée).

Garde-fous (identiques à l'assistant produit) : interrupteur **Paramètres › Assistant IA** (en pause : aucun appel),
clé, **plafond mensuel** du site (`budget.ts`). Chaque génération est tracée dans `ai_generations`
(`IMAGE_CATEGORY`, `category_id`, coût estimé). Le serveur ne reçoit jamais une clé de fichier du navigateur :
« Enregistrer » envoie l'identifiant de la génération, revérifié (type, statut « en attente », moins de 24 h,
fichier du dossier `categories/`).

Tests : `category-image-prompt.test.ts` (consigne), `image-ai.test.ts` (génération, validation, abandon, purge,
automatique), `actions.test.ts` (« Enregistrer », création), `category-tiles.test.ts` (rendu et replis).
