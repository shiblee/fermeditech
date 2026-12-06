-- Inquiries keep only a status set by an admin: NEW | RESOLVED | CLOSED | SPAM | INVALID.
UPDATE "inquiries" SET "status" = 'NEW' WHERE "status" IN ('IN_PROGRESS', 'AWAITING_CUSTOMER');
UPDATE "inquiries" SET "status" = 'RESOLVED' WHERE "status" = 'CONVERTED';
