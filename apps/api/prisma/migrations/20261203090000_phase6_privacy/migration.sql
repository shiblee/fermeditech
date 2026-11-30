-- AlterTable
ALTER TABLE "privacy_requests" ADD COLUMN     "completed_at" TIMESTAMP(3),
ADD COLUMN     "details" TEXT,
ADD COLUMN     "export_key" TEXT,
ADD COLUMN     "handled_by" UUID,
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'nl',
ADD COLUMN     "name" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'website',
ADD COLUMN     "verified_at" TIMESTAMP(3),
ADD COLUMN     "verify_token_hash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "privacy_requests_verify_token_hash_key" ON "privacy_requests"("verify_token_hash");

-- CreateIndex
CREATE INDEX "privacy_requests_status_due_at_idx" ON "privacy_requests"("status", "due_at");

