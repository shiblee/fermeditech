-- The website holiday form no longer asks for the country.
ALTER TABLE "holiday_requests" ALTER COLUMN "destination_country" DROP NOT NULL;
