-- AlterTable
ALTER TABLE "store_settings" ADD COLUMN     "openai_api_key_encrypted" TEXT,
ADD COLUMN     "openai_api_key_last4" TEXT,
ADD COLUMN     "openai_api_key_updated_at" TIMESTAMP(3);
