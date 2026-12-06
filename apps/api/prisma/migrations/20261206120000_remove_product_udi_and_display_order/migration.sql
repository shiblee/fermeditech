-- Products: the UDI-DI and display order fields were removed from the admin panel; drop them.
-- Product lists are now ordered by creation date.
ALTER TABLE "products" DROP COLUMN IF EXISTS "udi_di";
ALTER TABLE "products" DROP COLUMN IF EXISTS "sort_order";
