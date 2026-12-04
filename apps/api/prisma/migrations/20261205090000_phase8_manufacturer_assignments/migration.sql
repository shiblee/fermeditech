-- Phase 8: manufacturer accounts, unit assignments to customers, unit activity history.
-- CreateEnum
CREATE TYPE "UnitEventType" AS ENUM ('RECEIVED', 'ASSIGNED', 'RETURNED', 'CONDITION_CHANGED', 'MOVED', 'NOTE', 'EXPECTED_RETURN_CHANGED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "StockMovementType" ADD VALUE 'ASSIGN_OUT';
ALTER TYPE "StockMovementType" ADD VALUE 'ASSIGN_RETURN';

-- AlterEnum
ALTER TYPE "UnitCondition" ADD VALUE 'ASSIGNED';

-- AlterEnum
ALTER TYPE "UserType" ADD VALUE 'MANUFACTURER';

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "reference" TEXT;

-- AlterTable
ALTER TABLE "manufacturers" ADD COLUMN     "last_digest_at" TIMESTAMP(3),
ADD COLUMN     "notification_email" CITEXT,
ADD COLUMN     "notify_locale" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "weekly_digest" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "manufacturer_id" UUID;

-- CreateTable
CREATE TABLE "unit_assignments" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "unit_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_by" UUID,
    "expected_return_at" DATE,
    "returned_at" TIMESTAMP(3),
    "returned_by" UUID,
    "return_condition" "UnitCondition",
    "notes" TEXT,
    "return_notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "unit_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unit_events" (
    "id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "manufacturer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "assignment_id" UUID,
    "type" "UnitEventType" NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "actor_id" UUID,
    "notified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "unit_assignments_reference_key" ON "unit_assignments"("reference");

-- CreateIndex
CREATE INDEX "unit_assignments_customer_id_idx" ON "unit_assignments"("customer_id");

-- CreateIndex
CREATE INDEX "unit_assignments_unit_id_assigned_at_idx" ON "unit_assignments"("unit_id", "assigned_at");

-- CreateIndex
CREATE INDEX "unit_events_unit_id_created_at_idx" ON "unit_events"("unit_id", "created_at");

-- CreateIndex
CREATE INDEX "unit_events_manufacturer_id_created_at_idx" ON "unit_events"("manufacturer_id", "created_at");

-- CreateIndex
CREATE INDEX "unit_events_product_id_created_at_idx" ON "unit_events"("product_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "customers_reference_key" ON "customers"("reference");

-- CreateIndex
CREATE INDEX "users_manufacturer_id_idx" ON "users"("manufacturer_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_manufacturer_id_fkey" FOREIGN KEY ("manufacturer_id") REFERENCES "manufacturers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_assignments" ADD CONSTRAINT "unit_assignments_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "inventory_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_assignments" ADD CONSTRAINT "unit_assignments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_events" ADD CONSTRAINT "unit_events_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "inventory_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_events" ADD CONSTRAINT "unit_events_manufacturer_id_fkey" FOREIGN KEY ("manufacturer_id") REFERENCES "manufacturers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_events" ADD CONSTRAINT "unit_events_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "unit_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

