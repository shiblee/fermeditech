-- The manufacturer portal and its e-mails are removed (D37). Manufacturers get an Active/Inactive status.

-- Manufacturer accounts and everything that belongs only to them.
DELETE FROM "sessions" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "type" = 'MANUFACTURER');
DELETE FROM "auth_tokens" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "type" = 'MANUFACTURER') OR "purpose" = 'ACCOUNT_INVITE';
DELETE FROM "users" WHERE "type" = 'MANUFACTURER';
ALTER TABLE "users" DROP COLUMN "manufacturer_id";

-- Account type MANUFACTURER no longer exists.
ALTER TYPE "UserType" RENAME TO "UserType_old";
CREATE TYPE "UserType" AS ENUM ('ADMIN', 'CUSTOMER');
ALTER TABLE "users" ALTER COLUMN "type" TYPE "UserType" USING ("type"::text::"UserType");
DROP TYPE "UserType_old";

-- Notification and weekly digest settings.
ALTER TABLE "manufacturers" DROP COLUMN "notification_email";
ALTER TABLE "manufacturers" DROP COLUMN "notify_locale";
ALTER TABLE "manufacturers" DROP COLUMN "weekly_digest";
ALTER TABLE "manufacturers" DROP COLUMN "last_digest_at";
ALTER TABLE "manufacturers" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true;

-- Unit events were e-mailed to the manufacturer; they now only feed the admin timeline.
ALTER TABLE "unit_events" DROP COLUMN "manufacturer_id";
ALTER TABLE "unit_events" DROP COLUMN "notified_at";

-- E-mail templates that only manufacturers received.
DELETE FROM "email_templates" WHERE "key" IN ('manufacturer.activity', 'manufacturer.digest', 'auth.account_invite');
