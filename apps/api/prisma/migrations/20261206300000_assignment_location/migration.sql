-- Unit assignments record the full location (street and postal code next to the city). Admins only: manufacturers
-- and the AI only ever see the city.

-- AlterTable
ALTER TABLE "unit_assignments" ADD COLUMN     "contact_postal_code" TEXT,
ADD COLUMN     "contact_street" TEXT;

