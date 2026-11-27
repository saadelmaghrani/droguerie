# Commande directe (bouton « Acheter »)

Option **par produit**, **désactivée par défaut** (`products.direct_order_enabled`). Désactivée : le produit garde le
contact WhatsApp seul, comme avant. Activée : bouton **« Acheter »** sur la fiche (et dans la barre mobile), WhatsApp
reste disponible à côté.

## Parcours client

1. Fiche produit → « Acheter » → `/produits/<adresse>/commander` (récapitulatif du produit + formulaire).
2. Champs **obligatoires** : Nom, Ville, Adresse de livraison, Numéro de téléphone (`src/lib/order-form.ts`, testé :
   longueurs, téléphone normalisé au format international comme les numéros WhatsApp).
3. Envoi → commande enregistrée → `/commande/merci?n=<numéro>` : confirmation + numéro de demande, **aucune donnée
   personnelle** dans l'adresse ni sur la page. Aucun paiement en ligne : le magasin rappelle le client.
Les deux pages sont en `noindex`. Produit non commandable (option coupée, brouillon, masqué, catégorie masquée) →
« Page introuvable ».

## Sécurité (formulaire public, sans connexion)

`src/server/orders/actions.ts` revalide tout côté serveur :
- produit revérifié au moment de l'envoi (visible ET option active) — une option coupée pendant qu'un client remplit
  le formulaire refuse la demande avec un message clair ;
- champs revalidés (`validateOrder`), longueurs limitées ;
- champ piège invisible (robots) : demande ignorée sans rien enregistrer ;
- 5 demandes au plus par adresse IP sur 10 minutes (`src/lib/rate-window.ts`, testé ; mémoire du serveur).

## Données

Table `orders` : numéro court (`number`, auto-incrémenté), copie du produit (`product_name`, `product_reference`,
`unit_price` = prix **seulement s'il était affiché**, jamais un prix masqué), client (nom, ville, adresse, téléphone),
date. `product_id` passe à `NULL` si le produit est supprimé : la commande reste lisible.

## Administration

- Fiche produit › **Prix et commande** › interrupteur « Commande directe (bouton « Acheter ») ».
- Liste des produits : menu « … » › **Activer / Désactiver la commande directe** ; mention « Acheter » sous le statut.
- Menu **Commandes** (`/admin/commandes`) : demandes reçues, plus récentes en premier ; téléphone cliquable et lien
  « Confirmer sur WhatsApp » ; **compteurs par statut** en haut de page.
- **Statut** de suivi (`orders.status`) : Nouvelle (par défaut) · Confirmée · Livrée · Annulée ; **note interne**
  (`admin_note`, 500 caractères, jamais montrée au client).
- Menu « … » de chaque ligne (`order-actions.tsx`, actions `src/server/orders/admin-actions.ts`, `requireAdmin`) :
  - **Modifier** : nom, ville, adresse, téléphone, statut, note. Mêmes règles que le formulaire public
    (`validateOrderUpdate` dans `src/lib/order-form.ts`, testé) vérifiées dans le navigateur ET par le serveur ;
    téléphone normalisé au format international ;
  - **Supprimer** : confirmation (« irréversible »), puis suppression définitive de la ligne. Pour garder
    l'historique, préférer le statut « Annulée ».
- Les retours à la ligne envoyés par un formulaire (`\r\n`) sont enregistrés en `\n` (adresse, note).

## Limite connue (Next.js 16, rendu en streaming)

Une page introuvable rendue dans un `<Suspense>` (fiche ou formulaire d'un produit non visible) affiche « Page
introuvable » avec `noindex`, mais avec le code HTTP **200** (l'en-tête est déjà envoyé). Comportement existant de
toutes les fiches produit, pas propre à cette fonctionnalité.
