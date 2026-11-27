-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('NEW', 'CONFIRMED', 'DELIVERED', 'CANCELLED');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "admin_note" TEXT,
ADD COLUMN     "status" "order_status" NOT NULL DEFAULT 'NEW',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
