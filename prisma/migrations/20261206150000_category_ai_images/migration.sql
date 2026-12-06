-- Images de catégorie générées par l'IA (docs/categories.md › « Image de la catégorie »).
-- Rétrocompatible : nouvelle valeur d'énumération + colonne facultative ; aucune donnée modifiée.
-- L'image elle-même reste dans categories.image_key (déjà existant, facultatif).

-- AlterEnum
ALTER TYPE "ai_generation_type" ADD VALUE 'IMAGE_CATEGORY';

-- AlterTable
ALTER TABLE "ai_generations" ADD COLUMN "category_id" UUID;

-- CreateIndex
CREATE INDEX "ai_generations_category_id_idx" ON "ai_generations"("category_id");

-- AddForeignKey
ALTER TABLE "ai_generations" ADD CONSTRAINT "ai_generations_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
