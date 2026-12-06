-- Warehouses are removed (D55, client request 2026-12-06): units no longer have a warehouse, there is no warehouse
-- list and no "moved" event or transfer movement. A new unit only needs a serial number (and optional notes).

UPDATE "unit_events" SET "data" = "data" - 'warehouse' WHERE "data" ? 'warehouse';

-- AlterEnum
BEGIN;
CREATE TYPE "StockMovementType_new" AS ENUM ('RECEIPT', 'RELEASE', 'ASSIGN_OUT', 'ASSIGN_RETURN', 'SALE', 'MAINTENANCE_IN', 'MAINTENANCE_OUT', 'WRITE_OFF', 'ADJUSTMENT');
ALTER TABLE "stock_movements" ALTER COLUMN "type" TYPE "StockMovementType_new" USING ("type"::text::"StockMovementType_new");
ALTER TYPE "StockMovementType" RENAME TO "StockMovementType_old";
ALTER TYPE "StockMovementType_new" RENAME TO "StockMovementType";
DROP TYPE "public"."StockMovementType_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "UnitEventType_new" AS ENUM ('RECEIVED', 'ASSIGNED', 'RETURNED', 'CONDITION_CHANGED', 'NOTE', 'EXPECTED_RETURN_CHANGED');
ALTER TABLE "unit_events" ALTER COLUMN "type" TYPE "UnitEventType_new" USING ("type"::text::"UnitEventType_new");
ALTER TYPE "UnitEventType" RENAME TO "UnitEventType_old";
ALTER TYPE "UnitEventType_new" RENAME TO "UnitEventType";
DROP TYPE "public"."UnitEventType_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "inventory_units" DROP CONSTRAINT "inventory_units_warehouse_id_fkey";

-- AlterTable
ALTER TABLE "inventory_units" DROP COLUMN "warehouse_id";

-- AlterTable
ALTER TABLE "stock_movements" DROP COLUMN "from_warehouse_id",
DROP COLUMN "to_warehouse_id";

-- DropTable
DROP TABLE "warehouses";

