-- Our manufacturers are our partners (D50). The separate partners list goes: each partner's logo, website link,
-- position and visibility move to its manufacturer (matched by name; "DeVilbiss Healthcare" = DeVilbiss and
-- "GCE" = GCE Healthcare). A partner without a manufacturer becomes a new manufacturer. Partner sign-in accounts
-- move with it (users.type PARTNER -> MANUFACTURER, users.partner_id -> users.manufacturer_id).

ALTER TABLE "manufacturers" ADD COLUMN "logo_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "show_logo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "website_url" TEXT;
ALTER TABLE "users" ADD COLUMN "manufacturer_id" UUID;

CREATE TEMP TABLE partner_match AS
SELECT p.*, m.id AS manufacturer_id
FROM "partners" p
LEFT JOIN "manufacturers" m ON lower(m."name") = lower(CASE p."name" WHEN 'DeVilbiss Healthcare' THEN 'DeVilbiss' WHEN 'GCE' THEN 'GCE Healthcare' ELSE p."name" END);

INSERT INTO "manufacturers" ("id", "name", "slug", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), pm."name", trim(both '-' from lower(regexp_replace(pm."name", '[^a-zA-Z0-9]+', '-', 'g'))), true, now(), now()
FROM partner_match pm WHERE pm.manufacturer_id IS NULL
ON CONFLICT DO NOTHING;
UPDATE partner_match pm SET manufacturer_id = m."id" FROM "manufacturers" m WHERE pm.manufacturer_id IS NULL AND m."name" = pm."name";

UPDATE "manufacturers" m SET
  "logo_id" = COALESCE(m."logo_id", pm."logo_id"),
  "show_logo" = pm."is_visible",
  "logo_order" = pm."sort_order",
  "website_url" = COALESCE(m."website_url", pm."url")
FROM partner_match pm WHERE pm.manufacturer_id = m."id";

UPDATE "users" u SET "manufacturer_id" = pm.manufacturer_id FROM partner_match pm WHERE u."partner_id" = pm."id";
DELETE FROM "users" WHERE "type" = 'PARTNER' AND "manufacturer_id" IS NULL;
DROP TABLE partner_match;

-- PARTNER -> MANUFACTURER
ALTER TYPE "UserType" RENAME VALUE 'PARTNER' TO 'MANUFACTURER';

ALTER TABLE "users" DROP CONSTRAINT "users_partner_id_fkey";
DROP INDEX "users_partner_id_key";
ALTER TABLE "users" DROP COLUMN "partner_id";
DROP TABLE "partners";

CREATE UNIQUE INDEX "users_manufacturer_id_key" ON "users"("manufacturer_id");
ALTER TABLE "users" ADD CONSTRAINT "users_manufacturer_id_fkey" FOREIGN KEY ("manufacturer_id") REFERENCES "manufacturers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
