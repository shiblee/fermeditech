-- The "show the logos above the footer on every page" switch is removed (client request 2026-12-06): the strip
-- is always shown on pages without their own partner logos section.
DELETE FROM "settings" WHERE "key" = 'display.partners';
