-- AlterTable
ALTER TABLE "quotation_items" ADD COLUMN     "discount_bp" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "unit" TEXT NOT NULL DEFAULT 'PIECE';

-- AlterTable
ALTER TABLE "quotations" ADD COLUMN     "created_by" UUID,
ADD COLUMN     "decided_at" TIMESTAMP(3),
ADD COLUMN     "decision_name" TEXT,
ADD COLUMN     "decision_note" TEXT,
ADD COLUMN     "internal_note" TEXT,
ADD COLUMN     "intro_text" TEXT,
ADD COLUMN     "parent_id" UUID,
ADD COLUMN     "pdf_key" TEXT,
ADD COLUMN     "public_token" TEXT,
ADD COLUMN     "sent_at" TIMESTAMP(3),
ADD COLUMN     "title" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE UNIQUE INDEX "quotations_public_token_key" ON "quotations"("public_token");

-- CreateIndex
CREATE INDEX "quotations_customer_id_idx" ON "quotations"("customer_id");

-- CreateIndex
CREATE INDEX "quotations_status_valid_until_idx" ON "quotations"("status", "valid_until");

-- CreateIndex
CREATE INDEX "quotations_source_type_source_id_idx" ON "quotations"("source_type", "source_id");

