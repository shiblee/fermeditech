-- Removes the Knowledge centre (blog), Announcements, Redirects, Quotations and Rentals completely (D52, client
-- request 2026-12-06), on the website and in the admin. Equipment reservations were only made by rentals, so they
-- go too, with the unused holiday travel documents that were built from reserved units.

-- Data that only belonged to these features.
UPDATE "inventory_units" SET "condition" = 'AVAILABLE' WHERE "condition" IN ('RESERVED', 'RENTED');
UPDATE "inventory_units" SET "purpose" = 'LOAN' WHERE "purpose" = 'RENTAL';
DELETE FROM "stock_movements" WHERE "type" IN ('RESERVATION', 'RENTAL_OUT', 'RENTAL_RETURN');
UPDATE "inquiries" SET "type" = 'CONTACT' WHERE "type" = 'DEVICE_REGISTRATION';
DELETE FROM "settings" WHERE "key" = 'business.quotations';
UPDATE "settings" SET "value" = "value" - 'blog' - 'rentalInquiries' WHERE "key" = 'features';
DELETE FROM "retention_policies" WHERE "entity" IN ('rental_addresses', 'travel_documents');
DELETE FROM "menu_items" WHERE "link_type" = 'ROUTE' AND "route_key" = 'blog';
DELETE FROM "translation_strings" WHERE "namespace" IN ('blog', 'rent');
DELETE FROM "email_templates" WHERE "key" LIKE 'quotation.%' OR "key" LIKE 'rental.%';
DELETE FROM "reference_counters" WHERE "prefix" IN ('QUO', 'RNT');

-- AlterEnum
BEGIN;
CREATE TYPE "InquiryType_new" AS ENUM ('CONTACT', 'PRODUCT_INFO', 'SALES_QUOTE', 'RENTAL', 'MAINTENANCE', 'REPAIR', 'BREAKDOWN', 'HOLIDAY', 'TRAINING', 'CONSULTATION');
ALTER TABLE "inquiries" ALTER COLUMN "type" TYPE "InquiryType_new" USING ("type"::text::"InquiryType_new");
ALTER TYPE "InquiryType" RENAME TO "InquiryType_old";
ALTER TYPE "InquiryType_new" RENAME TO "InquiryType";
DROP TYPE "public"."InquiryType_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "StockMovementType_new" AS ENUM ('RECEIPT', 'TRANSFER', 'RELEASE', 'ASSIGN_OUT', 'ASSIGN_RETURN', 'SALE', 'MAINTENANCE_IN', 'MAINTENANCE_OUT', 'WRITE_OFF', 'ADJUSTMENT');
ALTER TABLE "stock_movements" ALTER COLUMN "type" TYPE "StockMovementType_new" USING ("type"::text::"StockMovementType_new");
ALTER TYPE "StockMovementType" RENAME TO "StockMovementType_old";
ALTER TYPE "StockMovementType_new" RENAME TO "StockMovementType";
DROP TYPE "public"."StockMovementType_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "UnitCondition_new" AS ENUM ('AVAILABLE', 'ASSIGNED', 'IN_MAINTENANCE', 'DAMAGED', 'RETIRED');
ALTER TABLE "public"."inventory_units" ALTER COLUMN "condition" DROP DEFAULT;
ALTER TABLE "inventory_units" ALTER COLUMN "condition" TYPE "UnitCondition_new" USING ("condition"::text::"UnitCondition_new");
ALTER TABLE "unit_assignments" ALTER COLUMN "return_condition" TYPE "UnitCondition_new" USING ("return_condition"::text::"UnitCondition_new");
ALTER TYPE "UnitCondition" RENAME TO "UnitCondition_old";
ALTER TYPE "UnitCondition_new" RENAME TO "UnitCondition";
DROP TYPE "public"."UnitCondition_old";
ALTER TABLE "inventory_units" ALTER COLUMN "condition" SET DEFAULT 'AVAILABLE';
COMMIT;

-- DropForeignKey
ALTER TABLE "blog_translations" DROP CONSTRAINT "blog_translations_post_id_fkey";

-- DropForeignKey
ALTER TABLE "equipment_reservations" DROP CONSTRAINT "equipment_reservations_unit_id_fkey";

-- DropForeignKey
ALTER TABLE "quotation_items" DROP CONSTRAINT "quotation_items_quotation_id_fkey";

-- DropForeignKey
ALTER TABLE "rental_items" DROP CONSTRAINT "rental_items_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "rental_returns" DROP CONSTRAINT "rental_returns_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "rental_status_history" DROP CONSTRAINT "rental_status_history_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "travel_documents" DROP CONSTRAINT "travel_documents_request_id_fkey";

-- AlterTable
ALTER TABLE "inventory_units" ALTER COLUMN "purpose" SET DEFAULT 'LOAN';

-- DropTable
DROP TABLE "announcements";

-- DropTable
DROP TABLE "blog_posts";

-- DropTable
DROP TABLE "blog_translations";

-- DropTable
DROP TABLE "equipment_reservations";

-- DropTable
DROP TABLE "quotation_items";

-- DropTable
DROP TABLE "quotations";

-- DropTable
DROP TABLE "redirects";

-- DropTable
DROP TABLE "rental_bookings";

-- DropTable
DROP TABLE "rental_items";

-- DropTable
DROP TABLE "rental_returns";

-- DropTable
DROP TABLE "rental_status_history";

-- DropTable
DROP TABLE "travel_documents";

