-- Sign-in history (sign-in, sign-out, failed attempt) per account.
CREATE TYPE "LoginEventType" AS ENUM ('LOGIN', 'LOGOUT', 'LOGIN_FAILED');
CREATE TABLE "login_events" (
  "id" BIGSERIAL NOT NULL,
  "user_id" UUID NOT NULL,
  "type" "LoginEventType" NOT NULL,
  "ip" TEXT,
  "user_agent" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "login_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "login_events_user_id_created_at_idx" ON "login_events"("user_id", "created_at");
ALTER TABLE "login_events" ADD CONSTRAINT "login_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Customers who signed up but did not confirm their e-mail yet now get a customer record at sign-up
-- (shown with a grey "not confirmed" icon). Create the missing records for existing sign-ups.
INSERT INTO "customers" ("id", "user_id", "email", "name", "phone", "preferred_locale", "created_at", "updated_at")
SELECT gen_random_uuid(), u."id", u."email", u."name", u."phone", u."locale", u."created_at", CURRENT_TIMESTAMP
FROM "users" u
WHERE u."type" = 'CUSTOMER' AND u."deleted_at" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "customers" c WHERE c."user_id" = u."id" OR c."email" = u."email");
