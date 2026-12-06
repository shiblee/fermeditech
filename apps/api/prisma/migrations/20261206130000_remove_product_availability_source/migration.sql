-- Products: availability is always set by hand. The "Source" setting (manual or derived from inventory units)
-- and the low-stock threshold that only applied to the inventory source were removed from the admin panel.
ALTER TABLE "products" DROP COLUMN IF EXISTS "availability_mode";
ALTER TABLE "products" DROP COLUMN IF EXISTS "low_stock_threshold";
DROP TYPE IF EXISTS "AvailabilityMode";
