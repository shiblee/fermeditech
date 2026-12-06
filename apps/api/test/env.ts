// Test environment: separate database, deterministic keys. Loaded before any app module.
process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? `postgresql://${process.env.USER}@localhost:5434/fermeditech_test`;
process.env.APP_ENCRYPTION_KEY = "0".repeat(64);
process.env.WEB_ORIGIN = "http://localhost:3100";
process.env.STORAGE_DIR = "./storage-test";
process.env.ADMIN_MFA_REQUIRED = "true"; // the MFA flows stay covered; the default (off) has its own test
process.env.SEED_ADMIN_EMAIL = "admin@test.local";
