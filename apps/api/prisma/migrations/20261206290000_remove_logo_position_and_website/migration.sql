-- Admin → Manufacturers no longer has "Position in the logo strip" or "Website" (client request 2026-12-06):
-- logos are shown alphabetically and do not link anywhere.
ALTER TABLE "manufacturers" DROP COLUMN "logo_order",
DROP COLUMN "website_url";
