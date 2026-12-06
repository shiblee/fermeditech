-- Privacy requests are removed completely (D53, client request 2026-12-06): the admin section, the request form on
-- the privacy page, the confirmation page, e-mails and the table. Such requests are now sent by e-mail to the privacy
-- address (Settings → Contact details) and handled by hand.

-- The form section on the privacy page becomes a text block with the e-mail address.
UPDATE "page_sections" s SET "type" = 'richText', "data" = jsonb_build_object(
  'title', COALESCE(s."data"->>'title', ''),
  'html', '<p>' || COALESCE(NULLIF(s."data"->>'intro', ''), '') ||
    CASE WHEN t."locale" = 'en'
      THEN ' Send your request by e-mail to <a href="mailto:' || p.email || '">' || p.email || '</a>.'
      ELSE ' Stuur uw verzoek per e-mail naar <a href="mailto:' || p.email || '">' || p.email || '</a>.' END || '</p>')
FROM "page_translations" t,
  (SELECT COALESCE(NULLIF("value"->>'privacyEmail', ''), 'info@fermeditech.nl') AS email FROM "settings" WHERE "key" = 'business.contact'
   UNION ALL SELECT 'info@fermeditech.nl' WHERE NOT EXISTS (SELECT 1 FROM "settings" WHERE "key" = 'business.contact') LIMIT 1) p
WHERE s."type" = 'privacyRequestForm' AND t."id" = s."page_translation_id";

DELETE FROM "translation_strings" WHERE "namespace" = 'priv';
DELETE FROM "email_templates" WHERE "key" LIKE 'privacy.%';
DELETE FROM "retention_policies" WHERE "entity" = 'privacy_exports';
DELETE FROM "reference_counters" WHERE "prefix" = 'PRV';

-- DropTable
DROP TABLE "privacy_requests";

-- DropEnum
DROP TYPE "PrivacyRequestType";

