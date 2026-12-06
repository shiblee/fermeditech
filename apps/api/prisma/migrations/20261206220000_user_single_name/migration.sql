-- Accounts keep one full name instead of first and last name.
ALTER TABLE "users" ADD COLUMN "name" TEXT;
UPDATE "users" SET "name" = btrim(concat_ws(' ', nullif(btrim("first_name"), ''), nullif(btrim("last_name"), '')));
UPDATE "users" SET "name" = split_part("email"::text, '@', 1) WHERE "name" IS NULL OR "name" = '';
ALTER TABLE "users" ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE "users" DROP COLUMN "first_name", DROP COLUMN "last_name";
