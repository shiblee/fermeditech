-- AlterTable
ALTER TABLE "redirects" ADD COLUMN     "last_hit_at" TIMESTAMP(3),
ADD COLUMN     "note" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "redirects_to_path_idx" ON "redirects"("to_path");

