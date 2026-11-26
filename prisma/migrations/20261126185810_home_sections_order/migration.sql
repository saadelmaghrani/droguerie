-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN     "home_sections_order" TEXT[] DEFAULT ARRAY['categories', 'featured', 'newArrivals']::TEXT[];
