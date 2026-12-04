-- Phase 8 integrity rules (separate migration: new enum values can only be used after they are committed).

-- A unit is with at most one customer at a time: one open assignment per unit, enforced by the database
-- (two admins assigning the same unit at the same moment cannot both succeed).
CREATE UNIQUE INDEX "unit_assignments_one_open" ON "unit_assignments"("unit_id") WHERE "returned_at" IS NULL;

-- Manufacturer accounts always belong to exactly one manufacturer; other accounts never do.
ALTER TABLE "users" ADD CONSTRAINT "users_manufacturer_link"
  CHECK (("type" = 'MANUFACTURER') = ("manufacturer_id" IS NOT NULL));

-- A return cannot be earlier than the hand-over.
ALTER TABLE "unit_assignments" ADD CONSTRAINT "unit_assignments_return_after_assign"
  CHECK ("returned_at" IS NULL OR "returned_at" >= "assigned_at");
