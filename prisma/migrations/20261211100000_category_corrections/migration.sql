-- Apprentissage de la catégorisation IA : corrections de catégorie faites par le magasin.
-- Nouvelle table seulement : aucune donnée existante modifiée.

-- CreateEnum
CREATE TYPE "CategoryCorrectionSource" AS ENUM ('AI_SUGGESTION', 'EDIT');

-- CreateTable
CREATE TABLE "category_corrections" (
    "id" UUID NOT NULL,
    "product_name" TEXT NOT NULL,
    "category_id" UUID NOT NULL,
    "previous_category_id" UUID,
    "source" "CategoryCorrectionSource" NOT NULL,
    "product_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "category_corrections_created_at_idx" ON "category_corrections"("created_at");

-- AddForeignKey
ALTER TABLE "category_corrections" ADD CONSTRAINT "category_corrections_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category_corrections" ADD CONSTRAINT "category_corrections_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

