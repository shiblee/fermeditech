-- Products are controlled by one switch: active (shown on the website) or inactive.
-- This replaces the verification step and the per-language publication status.

ALTER TABLE "products" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT false;

-- Products that were live before (verified, with at least one published language) stay live.
UPDATE "products" p SET "is_active" = true
WHERE p."needs_verification" = false
  AND EXISTS (
    SELECT 1 FROM "product_translations" t
    WHERE t."product_id" = p."id"
      AND (t."status" = 'PUBLISHED' OR (t."status" = 'SCHEDULED' AND t."publish_at" <= now()))
  );

ALTER TABLE "products" DROP COLUMN "needs_verification";

ALTER TABLE "product_translations" DROP COLUMN "status";
ALTER TABLE "product_translations" DROP COLUMN "translation_status";
ALTER TABLE "product_translations" DROP COLUMN "publish_at";

-- Specification values no longer need to be verified against a document.
ALTER TABLE "product_attribute_values" DROP COLUMN "source_doc_id";
ALTER TABLE "product_attribute_values" DROP COLUMN "verified_by";
ALTER TABLE "product_attribute_values" DROP COLUMN "verified_at";
