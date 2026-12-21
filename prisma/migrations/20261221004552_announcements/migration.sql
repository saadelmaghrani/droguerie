-- Bandeau d'annonce : nouvelle table + 3 colonnes AVEC valeur par défaut (données existantes inchangées).
-- Rétrocompatible : l'ancienne version du site ignore ces colonnes et cette table.

-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN     "announcement_bg_color" TEXT NOT NULL DEFAULT '#dc2626',
ADD COLUMN     "announcement_rotation_seconds" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "announcement_text_color" TEXT NOT NULL DEFAULT '#ffffff';

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "link_url" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "announcements_position_idx" ON "announcements"("position");
