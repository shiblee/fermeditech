-- AlterTable
ALTER TABLE "rental_bookings" ADD COLUMN     "customer_notes" TEXT,
ADD COLUMN     "delivery_method" TEXT NOT NULL DEFAULT 'DELIVERY',
ADD COLUMN     "internal_notes" TEXT,
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'nl',
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'website';

-- CreateTable
CREATE TABLE "rental_status_history" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "note" TEXT,
    "is_internal" BOOLEAN NOT NULL DEFAULT true,
    "actor_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rental_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rental_status_history_booking_id_created_at_idx" ON "rental_status_history"("booking_id", "created_at");

-- CreateIndex
CREATE INDEX "rental_bookings_status_starts_at_idx" ON "rental_bookings"("status", "starts_at");

-- CreateIndex
CREATE INDEX "rental_bookings_customer_id_idx" ON "rental_bookings"("customer_id");

-- AddForeignKey
ALTER TABLE "rental_status_history" ADD CONSTRAINT "rental_status_history_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "rental_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

