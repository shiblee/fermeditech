-- AlterTable
ALTER TABLE "devices" ADD COLUMN     "customer_notes" TEXT,
ADD COLUMN     "maintenance_interval_months" INTEGER,
ADD COLUMN     "qr_issued_at" TIMESTAMP(3),
ADD COLUMN     "reference" TEXT;

-- AlterTable
ALTER TABLE "email_logs" ADD COLUMN     "next_attempt_at" TIMESTAMP(3),
ADD COLUMN     "payload" JSONB,
ADD COLUMN     "subject" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "devices_reference_key" ON "devices"("reference");

-- CreateIndex
CREATE INDEX "email_logs_status_next_attempt_at_idx" ON "email_logs"("status", "next_attempt_at");

