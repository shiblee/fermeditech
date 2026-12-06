# Fermeditech Platform: Documentation

Phase 1 (Discovery & Architecture) deliverables, per spec §42, and phase status reports.

| # | Document | Contents |
|---|---|---|
| 01 | [Reference audit](01-reference-audit.md) | fermeditech.nl contact data, pages, URL redirect map, 19 products, supported equipment, content gaps |
| 02 | [Architecture](02-architecture.md) | Stack decision (and deviation from §34), system diagram, repo layout, 22 backend modules, cross-cutting rules |
| 03 | [Database](03-database.md) | Conventions, integrity constraints, ER diagram, §35 mapping. Schema: [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) |
| 04 | [Roles & permissions](04-roles-permissions.md) | Permission model (single admin type); no customer accounts (D48) |
| 05 | [Multilingual & sitemap](05-multilingual-and-sitemap.md) | Translation layers, fallback rules, routing, full NL/EN sitemap |
| 06 | [Design system](06-design-system.md) | Tokens with measured contrast, typography, components, layout, imagery |
| 07 | [Features, workflows & roadmap](07-features-workflows-roadmap.md) | Coverage matrix, workflow state machines, phase plan |
| 08 | [Testing & acceptance](08-testing-and-acceptance.md) | Test layers, mandatory cases, definition of done |
| 09 | [Decisions & open questions](09-decisions-and-open-questions.md) | Decision log, assumptions, **14 questions for the client**, risks |
| 10 | [Phase 2 status](10-phase-2-status.md) | What is built, how it was verified, known limitations |
| 11 | [Phase 3 status](11-phase-3-status.md) | Catalogue, documents, inventory; verification and fixes |
| 12 | [Phase 4 status](12-phase-4-status.md) | Customer portal, devices, QR codes, reminders, e-mail (portal and devices removed later, D48) |
| 13 | [Phase 5 status](13-phase-5-status.md) | Service & breakdowns, quotations, rentals, holiday oxygen, training (quotations and rentals removed later, D52) |
| 14 | [Phase 6 status](14-phase-6-status.md) | Knowledge centre, redirects (both removed later, D52), e-mail templates, consent & analytics, reports, privacy requests, staged edits, AI drafts |
| 15 | [Phase 7 status](15-phase-7-status.md) | Retention, S3 storage and virus scanning, migration, deployment, CI, security checklist, open launch tasks |
| 16 | [Accessibility statement (draft)](16-accessibility-statement-draft.md) | WCAG 2.2 AA statement for the client, with the manual checks still needed before publishing |
| 17 | [Manufacturer module](17-manufacturer-module.md) | Unit assignments, unit history and AI insights (admin only; manufacturer portal removed, D37) |
