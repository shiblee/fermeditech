-- Service requests use a short status list (see SERVICE_STATUSES in packages/shared). History rows keep their original values.
UPDATE "service_requests" SET "status" = 'UNDER_REVIEW' WHERE "status" IN ('ASSESSED', 'QUOTATION', 'CUSTOMER_APPROVAL', 'REOPENED');
UPDATE "service_requests" SET "status" = 'SCHEDULED' WHERE "status" IN ('RESCHEDULED', 'TECHNICIAN_ASSIGNED', 'DISPATCHED', 'REPLACEMENT_ALLOCATED');
UPDATE "service_requests" SET "status" = 'IN_PROGRESS' WHERE "status" IN ('ON_SITE', 'QUALITY_CHECK', 'ESCALATED');
UPDATE "service_requests" SET "status" = 'COMPLETED' WHERE "status" = 'RESOLVED';
