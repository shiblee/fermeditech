-- Company details, address and map location are fixed in code (COMPANY in packages/shared), not settings.
DELETE FROM "settings" WHERE "key" IN ('general.company', 'general.address', 'general.location');
-- The admin-users section was removed: there is one admin account, created by the seed.
DELETE FROM "permissions" WHERE "module" = 'users';
