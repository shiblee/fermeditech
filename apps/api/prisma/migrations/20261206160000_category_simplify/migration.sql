-- Categories: one Active/Inactive status set by the admin; no parent, display order or description.
-- The website orders categories like the Products menu (managed under Menus).
ALTER TABLE "categories" DROP CONSTRAINT IF EXISTS "categories_parent_id_fkey";
ALTER TABLE "categories" DROP COLUMN "parent_id";
ALTER TABLE "categories" DROP COLUMN "sort_order";
ALTER TABLE "categories" RENAME COLUMN "is_visible" TO "is_active";
ALTER TABLE "category_translations" DROP COLUMN "description";
