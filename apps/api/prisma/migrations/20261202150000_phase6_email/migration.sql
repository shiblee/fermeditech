-- AlterTable
ALTER TABLE "auth_tokens" ADD COLUMN     "payload" JSONB;

-- AlterTable
ALTER TABLE "email_template_translations" ADD COLUMN     "updated_by" UUID;

