-- Bandeau d'annonce : plus de couleur imposée en base. Colonnes facultatives : null = couleur du site.
-- Les couleurs déjà enregistrées sont CONSERVÉES telles quelles (aucune ligne modifiée).
-- Rétrocompatible : l'ancienne version du site lit ces colonnes avec un repli si elles sont vides.
ALTER TABLE "store_settings" ALTER COLUMN "announcement_bg_color" DROP NOT NULL,
ALTER COLUMN "announcement_bg_color" DROP DEFAULT,
ALTER COLUMN "announcement_text_color" DROP NOT NULL,
ALTER COLUMN "announcement_text_color" DROP DEFAULT;
