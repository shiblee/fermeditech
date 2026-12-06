-- Training was removed from the website and admin panel: drop the course list / booking block from pages.
-- Training courses, sessions and bookings stay in their tables (privacy exports still include them).
DELETE FROM "page_sections" WHERE "type" = 'trainingCatalogue';
