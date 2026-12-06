-- Customer panel removed (D48): no customer accounts, portal, contact records, customer devices or organizations.
-- Every request now keeps the sender's own details (contact_name, contact_email, contact_phone).
-- Leftover training tables (module removed earlier) go as well, and the role tables, which only held the
-- customer roles (every admin has every permission through the account type).

-- 1. Copy the sender's details from the contact record onto each request.
ALTER TABLE "service_requests" ADD COLUMN "contact_name" TEXT, ADD COLUMN "contact_email" CITEXT, ADD COLUMN "contact_phone" TEXT;
ALTER TABLE "quotations" ADD COLUMN "contact_name" TEXT, ADD COLUMN "contact_email" CITEXT, ADD COLUMN "contact_phone" TEXT, ADD COLUMN "contact_address" JSONB;
ALTER TABLE "rental_bookings" ADD COLUMN "contact_name" TEXT, ADD COLUMN "contact_email" CITEXT, ADD COLUMN "contact_phone" TEXT;
ALTER TABLE "holiday_requests" ADD COLUMN "contact_name" TEXT, ADD COLUMN "contact_email" CITEXT, ADD COLUMN "contact_phone" TEXT;
ALTER TABLE "inquiries" ADD COLUMN "contact_name" TEXT, ADD COLUMN "contact_email" CITEXT, ADD COLUMN "contact_phone" TEXT, ADD COLUMN "contact_address" JSONB;
ALTER TABLE "unit_assignments" ADD COLUMN "contact_name" TEXT, ADD COLUMN "contact_email" CITEXT, ADD COLUMN "contact_phone" TEXT, ADD COLUMN "contact_city" TEXT;

UPDATE "service_requests" t SET "contact_name" = c."name", "contact_email" = c."email", "contact_phone" = c."phone" FROM "customers" c WHERE c."id" = t."customer_id";
UPDATE "rental_bookings" t SET "contact_name" = c."name", "contact_email" = c."email", "contact_phone" = c."phone" FROM "customers" c WHERE c."id" = t."customer_id";
UPDATE "holiday_requests" t SET "contact_name" = c."name", "contact_email" = c."email", "contact_phone" = c."phone" FROM "customers" c WHERE c."id" = t."customer_id";
UPDATE "quotations" t SET "contact_name" = c."name", "contact_email" = c."email", "contact_phone" = c."phone",
  "contact_address" = CASE WHEN COALESCE(c."street", c."postal_code", c."city") IS NULL THEN NULL ELSE jsonb_strip_nulls(jsonb_build_object('street', c."street", 'postalCode', c."postal_code", 'city', c."city", 'country', c."country")) END
  FROM "customers" c WHERE c."id" = t."customer_id";
UPDATE "inquiries" t SET "contact_name" = c."name", "contact_email" = c."email", "contact_phone" = c."phone",
  "contact_address" = CASE WHEN COALESCE(c."street", c."postal_code", c."city") IS NULL THEN NULL ELSE jsonb_strip_nulls(jsonb_build_object('street', c."street", 'postalCode', c."postal_code", 'city', c."city", 'country', c."country")) END
  FROM "customers" c WHERE c."id" = t."customer_id";
UPDATE "unit_assignments" t SET "contact_name" = c."name", "contact_email" = c."email", "contact_phone" = c."phone", "contact_city" = c."city" FROM "customers" c WHERE c."id" = t."customer_id";

ALTER TABLE "service_requests" ALTER COLUMN "contact_name" SET NOT NULL, ALTER COLUMN "contact_email" SET NOT NULL;
ALTER TABLE "quotations" ALTER COLUMN "contact_name" SET NOT NULL, ALTER COLUMN "contact_email" SET NOT NULL;
ALTER TABLE "rental_bookings" ALTER COLUMN "contact_name" SET NOT NULL, ALTER COLUMN "contact_email" SET NOT NULL;
ALTER TABLE "holiday_requests" ALTER COLUMN "contact_name" SET NOT NULL, ALTER COLUMN "contact_email" SET NOT NULL;
ALTER TABLE "inquiries" ALTER COLUMN "contact_name" SET NOT NULL, ALTER COLUMN "contact_email" SET NOT NULL;
ALTER TABLE "unit_assignments" ALTER COLUMN "contact_name" SET NOT NULL;



-- 2. Customer accounts and everything that only existed for them.
DELETE FROM "consent_records" WHERE "subject_key" IN (SELECT "id"::text FROM "users" WHERE "type" = 'CUSTOMER');
DELETE FROM "auth_tokens" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "type" = 'CUSTOMER');
DELETE FROM "sessions" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "type" = 'CUSTOMER');
UPDATE "audit_logs" SET "actor_id" = NULL WHERE "actor_id" IN (SELECT "id" FROM "users" WHERE "type" = 'CUSTOMER');
DROP TABLE "role_permissions";
DROP TABLE "user_roles";
DROP TABLE "roles";
DROP TABLE "permissions";
DELETE FROM "users" WHERE "type" = 'CUSTOMER';
DELETE FROM "auth_tokens" WHERE "purpose" IN ('EMAIL_VERIFY', 'ORG_INVITE');
UPDATE "settings" SET "value" = "value" - 'customerRegistration' - 'deviceRegistration' - 'trainingBookings' WHERE "key" = 'features';
-- Website texts that pointed to the customer portal.
DELETE FROM "translation_strings" WHERE ("namespace", "key") IN (('svc', 'portalHint'), ('priv', 'portalHint'));
-- E-mail templates that only served customer accounts and devices (their edited texts cascade).
DELETE FROM "email_templates" WHERE "key" IN ('auth.verify_email', 'auth.welcome', 'org.invite', 'device.approved', 'device.correction_requested', 'device.rejected', 'device.reminder', 'device.transferred');
DELETE FROM "retention_policies" WHERE "entity" IN ('login_events', 'notifications');
DELETE FROM "reference_counters" WHERE "prefix" IN ('DEV', 'CUS', 'TRN');

-- AlterEnum
CREATE TYPE "UserType_new" AS ENUM ('ADMIN');
ALTER TABLE "users" ALTER COLUMN "type" TYPE "UserType_new" USING ("type"::text::"UserType_new");
ALTER TYPE "UserType" RENAME TO "UserType_old";
ALTER TYPE "UserType_new" RENAME TO "UserType";
DROP TYPE "public"."UserType_old";


-- DropForeignKey
ALTER TABLE "customers" DROP CONSTRAINT "customers_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "customers" DROP CONSTRAINT "customers_user_id_fkey";

-- DropForeignKey
ALTER TABLE "departments" DROP CONSTRAINT "departments_location_id_fkey";

-- DropForeignKey
ALTER TABLE "departments" DROP CONSTRAINT "departments_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "device_ownership_history" DROP CONSTRAINT "device_ownership_history_device_id_fkey";

-- DropForeignKey
ALTER TABLE "device_status_history" DROP CONSTRAINT "device_status_history_device_id_fkey";

-- DropForeignKey
ALTER TABLE "devices" DROP CONSTRAINT "devices_customer_id_fkey";

-- DropForeignKey
ALTER TABLE "devices" DROP CONSTRAINT "devices_department_id_fkey";

-- DropForeignKey
ALTER TABLE "devices" DROP CONSTRAINT "devices_location_id_fkey";

-- DropForeignKey
ALTER TABLE "devices" DROP CONSTRAINT "devices_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "devices" DROP CONSTRAINT "devices_product_id_fkey";

-- DropForeignKey
ALTER TABLE "holiday_requests" DROP CONSTRAINT "holiday_requests_customer_id_fkey";

-- DropForeignKey
ALTER TABLE "inquiries" DROP CONSTRAINT "inquiries_customer_id_fkey";

-- DropForeignKey
ALTER TABLE "login_events" DROP CONSTRAINT "login_events_user_id_fkey";

-- DropForeignKey
ALTER TABLE "maintenance_schedules" DROP CONSTRAINT "maintenance_schedules_device_id_fkey";

-- DropForeignKey
ALTER TABLE "organization_locations" DROP CONSTRAINT "organization_locations_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "organization_users" DROP CONSTRAINT "organization_users_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "organization_users" DROP CONSTRAINT "organization_users_user_id_fkey";

-- DropForeignKey
ALTER TABLE "participants" DROP CONSTRAINT "participants_booking_id_fkey";

-- DropForeignKey
ALTER TABLE "quotations" DROP CONSTRAINT "quotations_customer_id_fkey";

-- DropForeignKey
ALTER TABLE "rental_bookings" DROP CONSTRAINT "rental_bookings_customer_id_fkey";

-- DropForeignKey
ALTER TABLE "service_requests" DROP CONSTRAINT "service_requests_customer_id_fkey";

-- DropForeignKey
ALTER TABLE "service_requests" DROP CONSTRAINT "service_requests_device_id_fkey";

-- DropForeignKey
ALTER TABLE "training_bookings" DROP CONSTRAINT "training_bookings_customer_id_fkey";

-- DropForeignKey
ALTER TABLE "training_bookings" DROP CONSTRAINT "training_bookings_session_id_fkey";

-- DropForeignKey
ALTER TABLE "training_certificates" DROP CONSTRAINT "training_certificates_participant_id_fkey";

-- DropForeignKey
ALTER TABLE "training_sessions" DROP CONSTRAINT "training_sessions_course_id_fkey";

-- DropForeignKey
ALTER TABLE "training_sessions" DROP CONSTRAINT "training_sessions_trainer_id_fkey";

-- DropForeignKey
ALTER TABLE "training_translations" DROP CONSTRAINT "training_translations_course_id_fkey";

-- DropForeignKey
ALTER TABLE "unit_assignments" DROP CONSTRAINT "unit_assignments_customer_id_fkey";

-- DropIndex
DROP INDEX "holiday_requests_customer_id_idx";

-- DropIndex
DROP INDEX "quotations_customer_id_idx";

-- DropIndex
DROP INDEX "rental_bookings_customer_id_idx";

-- DropIndex
DROP INDEX "service_requests_customer_id_idx";

-- DropIndex
DROP INDEX "unit_assignments_customer_id_idx";

-- AlterTable
ALTER TABLE "privacy_requests" DROP COLUMN "customer_id";

-- Request columns that pointed at contact records and devices
ALTER TABLE "service_requests" DROP COLUMN "customer_id", DROP COLUMN "device_id";
ALTER TABLE "quotations" DROP COLUMN "customer_id";
ALTER TABLE "rental_bookings" DROP COLUMN "customer_id";
ALTER TABLE "holiday_requests" DROP COLUMN "customer_id";
ALTER TABLE "inquiries" DROP COLUMN "customer_id";
ALTER TABLE "unit_assignments" DROP COLUMN "customer_id";

-- DropTable
DROP TABLE "customers";

-- DropTable
DROP TABLE "departments";

-- DropTable
DROP TABLE "device_ownership_history";

-- DropTable
DROP TABLE "device_status_history";

-- DropTable
DROP TABLE "devices";

-- DropTable
DROP TABLE "login_events";

-- DropTable
DROP TABLE "maintenance_schedules";

-- DropTable
DROP TABLE "notifications";

-- DropTable
DROP TABLE "organization_locations";

-- DropTable
DROP TABLE "organization_users";

-- DropTable
DROP TABLE "organizations";

-- DropTable
DROP TABLE "participants";

-- DropTable
DROP TABLE "reminder_dispatches";

-- DropTable
DROP TABLE "trainers";

-- DropTable
DROP TABLE "training_bookings";

-- DropTable
DROP TABLE "training_certificates";

-- DropTable
DROP TABLE "training_courses";

-- DropTable
DROP TABLE "training_sessions";

-- DropTable
DROP TABLE "training_translations";

-- DropEnum
DROP TYPE "DeviceMaintenanceStatus";

-- DropEnum
DROP TYPE "DeviceOperationalStatus";

-- DropEnum
DROP TYPE "LoginEventType";

-- DropEnum
DROP TYPE "OrgMemberRole";

-- DropEnum
DROP TYPE "OwnershipType";

-- DropEnum
DROP TYPE "RegistrationStatus";

-- CreateIndex
CREATE INDEX "holiday_requests_contact_email_idx" ON "holiday_requests"("contact_email");

-- CreateIndex
CREATE INDEX "quotations_contact_email_idx" ON "quotations"("contact_email");

-- CreateIndex
CREATE INDEX "rental_bookings_contact_email_idx" ON "rental_bookings"("contact_email");

-- CreateIndex
CREATE INDEX "service_requests_contact_email_idx" ON "service_requests"("contact_email");

-- CreateIndex
CREATE INDEX "unit_assignments_contact_name_idx" ON "unit_assignments"("contact_name");

