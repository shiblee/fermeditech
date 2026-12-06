-- Social media links and brand colours are no longer settings: social links were never shown on the website,
-- and the brand colours are fixed in code (DEFAULT_BRAND in packages/shared).
DELETE FROM "settings" WHERE "key" IN ('social', 'branding.colors');
