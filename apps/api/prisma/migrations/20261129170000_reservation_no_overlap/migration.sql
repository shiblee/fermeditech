-- Spec §12: prevent overlapping reservations for an individual device at database level.
ALTER TABLE "equipment_reservations"
  ADD CONSTRAINT "equipment_reservations_no_overlap"
  EXCLUDE USING gist (
    "unit_id" WITH =,
    tsrange("starts_at", "ends_at", '[)') WITH &&
  ) WHERE ("released_at" IS NULL);

ALTER TABLE "equipment_reservations"
  ADD CONSTRAINT "equipment_reservations_valid_range" CHECK ("ends_at" > "starts_at");

-- Spec §17.2: only one active registration per manufacturer + normalized serial is already
-- enforced by devices_manufacturer_name_serial_normalized_key.
