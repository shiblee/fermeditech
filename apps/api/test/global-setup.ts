// Applies migrations and the idempotent seed to the dedicated test database.
// Non-destructive: tests reset only the fixtures they create themselves (see api.test.ts).
import { execSync } from "node:child_process";

export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "mysql://root@localhost:3306/fermeditech_test";
  if (!/_test\b/.test(url)) throw new Error("Refusing to run tests against a database whose name does not end in _test");
  const env = { ...process.env, DATABASE_URL: url, APP_ENCRYPTION_KEY: "0".repeat(64), SEED_ADMIN_EMAIL: "admin@test.local", SEED_NO_CREDENTIALS_FILE: "1" };
  if (process.env.API_TARGET_URL) {
    // Contract run against the Laravel version: its own migration creates the schema (MariaDB), then the same seed.
    const db = new URL(url);
    execSync("php artisan migrate:fresh --force", {
      cwd: new URL("../../backend/", import.meta.url).pathname, stdio: "pipe",
      env: { ...process.env, DB_HOST: db.hostname, DB_PORT: db.port || "3306", DB_DATABASE: db.pathname.slice(1), DB_USERNAME: decodeURIComponent(db.username), DB_PASSWORD: decodeURIComponent(db.password) },
    });
  } else {
    execSync("npx prisma migrate deploy", { env, stdio: "pipe" });
  }
  execSync("npx tsx prisma/seed/index.ts", { env, stdio: "pipe" });
}
