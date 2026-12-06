-- Products are no longer deleted; the admin deactivates them instead (D34).
-- Any product that was deleted becomes inactive, so it stays off the website.
UPDATE "products" SET "is_active" = false WHERE "deleted_at" IS NOT NULL;
ALTER TABLE "products" DROP COLUMN "deleted_at";
