-- Plusieurs Pixels Meta : liste JSON [{ "id": "<chiffres>", "label": "", "active": true }].
-- L'identifiant unique existant (meta_pixel_id) est REPRIS dans la liste avant la suppression de la colonne ;
-- l'interrupteur général meta_pixel_enabled est conservé tel quel (même comportement qu'avant).

-- 1. Nouvelle colonne
ALTER TABLE "store_settings" ADD COLUMN "meta_pixels" JSONB NOT NULL DEFAULT '[]';

-- 2. Reprise de l'identifiant existant (actif dans la liste ; l'interrupteur général décide toujours du chargement)
UPDATE "store_settings"
SET "meta_pixels" = jsonb_build_array(jsonb_build_object('id', btrim("meta_pixel_id"), 'label', '', 'active', true))
WHERE "meta_pixel_id" IS NOT NULL AND btrim("meta_pixel_id") <> '';

-- 3. Ancienne colonne (désormais dans meta_pixels)
ALTER TABLE "store_settings" DROP COLUMN "meta_pixel_id";
