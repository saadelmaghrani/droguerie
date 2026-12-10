-- Favicon du site (icône de l'onglet), choisi dans Paramètres › Identité. NULL = icône par défaut.
-- Colonne facultative ajoutée : aucune donnée existante modifiée.
ALTER TABLE "store_settings" ADD COLUMN "favicon_key" TEXT;
