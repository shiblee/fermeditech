-- Website visitor statistics are removed (D57, client request 2026-12-06): no tracking, no cookie banner, no
-- Website tab on the Dashboard. The stored cookie choices go too; the health-data consent of holiday requests stays.
DELETE FROM "consent_records" WHERE "purpose" <> 'NECESSARY';
UPDATE "settings" SET "value" = "value" - 'analytics' WHERE "key" = 'features';
DELETE FROM "retention_policies" WHERE "entity" = 'analytics_events';
DELETE FROM "translation_strings" WHERE "namespace" = 'consent';

-- AlterEnum
BEGIN;
CREATE TYPE "ConsentPurpose_new" AS ENUM ('NECESSARY');
ALTER TABLE "consent_records" ALTER COLUMN "purpose" TYPE "ConsentPurpose_new" USING ("purpose"::text::"ConsentPurpose_new");
ALTER TYPE "ConsentPurpose" RENAME TO "ConsentPurpose_old";
ALTER TYPE "ConsentPurpose_new" RENAME TO "ConsentPurpose";
DROP TYPE "public"."ConsentPurpose_old";
COMMIT;

-- DropTable
DROP TABLE "analytics_events";
