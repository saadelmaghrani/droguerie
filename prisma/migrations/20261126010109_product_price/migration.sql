-- AlterTable
ALTER TABLE "products" ADD COLUMN     "price" DECIMAL(10,2),
ADD COLUMN     "show_price" BOOLEAN NOT NULL DEFAULT false;
