-- AlterTable
ALTER TABLE "page_translations" ADD COLUMN     "draft" JSONB,
ADD COLUMN     "draft_updated_at" TIMESTAMP(3),
ADD COLUMN     "draft_updated_by" UUID;

