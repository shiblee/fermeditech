-- Holiday oxygen requests use the same short status list as service requests (HOLIDAY_STATUSES in packages/shared).
-- History rows keep their original values.
UPDATE "holiday_requests" SET "status" = 'UNDER_REVIEW' WHERE "status" IN ('REQUIREMENTS_REVIEW', 'AVAILABILITY_CONFIRMED', 'QUOTATION', 'ACCEPTED');
UPDATE "holiday_requests" SET "status" = 'SCHEDULED' WHERE "status" IN ('EQUIPMENT_RESERVED', 'DELIVERY_SCHEDULED');
UPDATE "holiday_requests" SET "status" = 'IN_PROGRESS' WHERE "status" IN ('DELIVERED', 'COLLECTION');
UPDATE "holiday_requests" SET "status" = 'CLOSED' WHERE "status" = 'DECLINED';
