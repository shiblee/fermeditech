-- Manufacturers: only a name (plus portal and e-mail settings); website and description removed.
ALTER TABLE "manufacturers" DROP COLUMN "website";
ALTER TABLE "manufacturers" DROP COLUMN "description";
