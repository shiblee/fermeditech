-- One admin account type with full access: no staff job roles any more.
ALTER TYPE "UserType" RENAME VALUE 'STAFF' TO 'ADMIN';

-- Remove the staff job roles (role_permissions cascade). Portal roles (org_admin, org_staff, customer) stay.
DELETE FROM "user_roles" WHERE "role_id" IN (SELECT "id" FROM "roles" WHERE "key" NOT IN ('org_admin', 'org_staff', 'customer'));
DELETE FROM "roles" WHERE "key" NOT IN ('org_admin', 'org_staff', 'customer');

-- The "roles" permission module no longer exists.
DELETE FROM "permissions" WHERE "module" = 'roles';

-- Bookings and privacy requests entered in the admin panel.
UPDATE "rental_bookings" SET "source" = 'admin' WHERE "source" = 'staff';
UPDATE "privacy_requests" SET "source" = 'admin' WHERE "source" = 'staff';
