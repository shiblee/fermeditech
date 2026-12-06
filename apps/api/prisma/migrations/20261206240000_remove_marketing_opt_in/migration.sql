-- The marketing opt-in is no longer asked at registration or kept in the profile (D45).
ALTER TABLE "users" DROP COLUMN "marketing_opt_in";
