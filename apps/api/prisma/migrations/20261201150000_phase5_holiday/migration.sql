-- AlterTable
ALTER TABLE "holiday_requests" ADD COLUMN     "internal_notes" TEXT,
ADD COLUMN     "privacy_ack_at" TIMESTAMP(3),
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'website';

-- AlterTable
ALTER TABLE "travel_documents" ADD COLUMN     "created_by" UUID,
ADD COLUMN     "file_key" TEXT,
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'en',
ALTER COLUMN "media_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "holiday_status_history" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "note" TEXT,
    "is_internal" BOOLEAN NOT NULL DEFAULT true,
    "actor_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "holiday_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "holiday_status_history_request_id_created_at_idx" ON "holiday_status_history"("request_id", "created_at");

-- CreateIndex
CREATE INDEX "holiday_requests_status_travel_from_idx" ON "holiday_requests"("status", "travel_from");

-- CreateIndex
CREATE INDEX "holiday_requests_customer_id_idx" ON "holiday_requests"("customer_id");

-- AddForeignKey
ALTER TABLE "holiday_status_history" ADD CONSTRAINT "holiday_status_history_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "holiday_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

