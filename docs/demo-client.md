# Mode « présentation client » (`DEMO_CLIENT_STAGE`)

Version réduite du site (~30 %) pour une présentation, **sans rien supprimer** : aucune donnée n'est effacée
ni modifiée, les fonctionnalités avancées sont seulement masquées et leurs pages / actions bloquées.

## Activer

Dans `.env` :

```env
DEMO_CLIENT_STAGE=1      # ou NEXT_PUBLIC_DEMO_CLIENT_STAGE=1 (« 1 » ou « true »)
```

Puis **redémarrer** le serveur (`npm run dev`), ou en production **`npm run build` puis `npm start`**
(certaines pages sont pré-calculées au build : un simple redémarrage ne suffit pas).

## Ce qui change quand il est actif

| | Masqué / bloqué | Conservé |
|---|---|---|
| Site public | Bouton « Acheter » (fiche + barre mobile) ; `/produits/<produit>/commander` et `/commande/merci` → page introuvable ; envoi du formulaire de commande refusé | Accueil, catalogue, catégories, fiches produits avec bouton WhatsApp, informations du magasin |
| Menu admin | « Commandes », « Statistiques » (pages introuvables même par l'adresse directe) | Tableau de bord, Produits, Catégories, WhatsApp, Paramètres, Mon compte |
| Tableau de bord | Bloc « Les 7 derniers jours » (statistiques) | Compteurs produits / catégories / numéros WhatsApp |
| Produits | Interrupteur « Commande directe », badge « Acheter » et action de la liste ; « Générer avec l'IA » ; badges IA / fond blanc et « Revenir à la photo d'origine » | Liste, filtres, ajout / modification, photos (ajout, ordre, principale, suppression), import |
| Paramètres | Assistant IA, Message WhatsApp, Référencement Google, Pixel Meta | Identité, bannière, informations pratiques, réseaux sociaux, sections de l'accueil |

Les réglages masqués **restent enregistrés** (ex. un produit avec commande directe la retrouve dès la
désactivation du mode ; un enregistrement des paramètres renvoie les valeurs masquées telles quelles).

## Désactiver (après le rendez-vous)

1. Dans `.env` : `DEMO_CLIENT_STAGE=0` (ou supprimer la ligne ; idem pour `NEXT_PUBLIC_DEMO_CLIENT_STAGE`).
2. Redémarrer `npm run dev` — en production : `npm run build` puis `npm start`.

Le site complet revient exactement comme avant.

Code : `src/lib/demo-stage.ts` (`isDemoClientStage()`, lu côté serveur uniquement).
