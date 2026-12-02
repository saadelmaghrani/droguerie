-- Pictogrammes de catégorie ajoutés depuis l'admin (fichiers SVG dans UPLOAD_DIR/icons).
CREATE TABLE "custom_icons" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_icons_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "custom_icons_key_key" ON "custom_icons"("key");
