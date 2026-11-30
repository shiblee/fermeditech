-- AlterTable
ALTER TABLE "participants" ADD COLUMN     "result" TEXT,
ADD COLUMN     "role" TEXT;

-- AlterTable
ALTER TABLE "training_bookings" ADD COLUMN     "course_id" UUID,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'SESSION',
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'nl',
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "organization_name" TEXT,
ADD COLUMN     "preferred_dates" TEXT,
ADD COLUMN     "privacy_ack_at" TIMESTAMP(3),
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "training_certificates" ADD COLUMN     "file_key" TEXT,
ADD COLUMN     "revoked_at" TIMESTAMP(3),
ADD COLUMN     "valid_until" TIMESTAMP(3),
ADD COLUMN     "verify_token" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "training_courses" ADD COLUMN     "certificate_validity_months" INTEGER,
ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "on_site_available" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "price_cents" INTEGER,
ADD COLUMN     "sort_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "vat_rate_bp" INTEGER NOT NULL DEFAULT 2100;

-- AlterTable
ALTER TABLE "training_sessions" ADD COLUMN     "is_private" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "language" TEXT NOT NULL DEFAULT 'nl',
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'SCHEDULED';

-- AlterTable
ALTER TABLE "training_translations" ADD COLUMN     "certificate_text" TEXT;

-- CreateIndex
CREATE INDEX "training_bookings_session_id_status_idx" ON "training_bookings"("session_id", "status");

-- CreateIndex
CREATE INDEX "training_bookings_customer_id_idx" ON "training_bookings"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "training_certificates_verify_token_key" ON "training_certificates"("verify_token");

-- CreateIndex
CREATE INDEX "training_sessions_course_id_starts_at_idx" ON "training_sessions"("course_id", "starts_at");

