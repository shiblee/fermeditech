-- Partner panel, step 1 (D49): each partner can have one sign-in account (users.type = PARTNER, users.partner_id).
-- Deleting a partner deletes its account and sessions.

-- AlterEnum
ALTER TYPE "UserType" ADD VALUE 'PARTNER';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "partner_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "users_partner_id_key" ON "users"("partner_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

