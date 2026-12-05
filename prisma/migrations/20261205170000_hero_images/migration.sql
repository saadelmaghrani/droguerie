-- Bannière d'accueil : jusqu'à 3 images ordonnées (avant : une seule, hero_image_key).
-- L'image existante devient la 1re de la liste ; aucune donnée perdue.
ALTER TABLE "store_settings" ADD COLUMN "hero_image_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
UPDATE "store_settings" SET "hero_image_keys" = ARRAY["hero_image_key"] WHERE "hero_image_key" IS NOT NULL;
ALTER TABLE "store_settings" DROP COLUMN "hero_image_key";

-- Garde-fou en base (en plus de la validation serveur) : 3 images au plus, aucune valeur vide.
ALTER TABLE "store_settings" ADD CONSTRAINT "store_settings_hero_image_keys_max"
  CHECK (cardinality("hero_image_keys") <= 3 AND array_position("hero_image_keys", NULL) IS NULL);
