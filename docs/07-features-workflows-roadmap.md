# 07 — Feature Coverage Matrix, Workflows & Roadmap

> **Update 2026-12-06 (D52):** the Knowledge centre, announcements, redirects, quotations and rentals (with equipment reservations and holiday travel documents) were removed completely, and Reports moved into the Dashboard. Parts of this document that describe those features are kept for history only.

> **Update 2026-12-06 (D48):** there are no customer accounts any more. The customer portal, customer devices (with QR pages and reminders), organizations, notifications and the login history were removed, with their tables. Each request stores the sender's name, e-mail and phone itself. Parts of this document that describe those features are kept for history only.

## 1. Feature coverage matrix

Status: ✅ built (phases 2–5) · ✅🔨 designed, to build in the named phase · ❓ needs client decision (see 09)

| Spec § | Feature | Existing site | New platform | Data model | Phase | Status |
|---|---|---|---|---|---|---|
| 5–6 | Admin-managed navigation, mega menus, header, utility bar, announcements | Static menu | Fully dynamic, per locale | menus, menu_items(+tr), announcements, settings | 2 | ✅🔨 |
| 7 | Homepage section builder (ordering, visibility, scheduling, per-locale) | Static | Predefined blocks, drag-and-drop | pages/page_sections | 2 | ✅🔨 |
| 7.5 | Trust indicators (no fabricated stats) | — | Text-only blocks; numbers only if client supplies proof | page_sections | 2 | ✅🔨 ❓ |
| 7.7 | Testimonials with consent | — | Consent date required | testimonials | 2 | ✅🔨 |
| 8 | Catalogue: categories, filters, search, grid/list, compare, shareable URLs | 19 popups | Full catalogue | products(+tr), categories(+tr), manufacturers, attributes | 3 | ✅🔨 |
| 8.4 | Product detail: gallery, specs, manuals, CTAs, related | Popup + PDF | Dedicated SSR page | product_images/_documents/_relationships | 3 | ✅🔨 |
| 8.5 | Product admin: active/inactive switch, bulk edit, CSV import, soft delete (D34) | — | Full CRUD | is_active, deleted_at | 3 | ✅🔨 |
| 8.2 | Initial catalogue: 19 products + supported equipment | Yes | Imported as DRAFT + `needs_verification` | seed | 3 | ✅🔨 |
| 9 | Inventory: units, warehouses, movements, availability derivation, low stock | — | Yes | inventory_units, stock_movements, warehouses | 3 | ✅🔨 |
| 10 | Maintenance & repair requests, technicians, appointments, reports, checklist | Text only | Full workflow | service_requests + 5 tables | 5 | ✅ |
| 11 | 24/7 breakdown page + incident management | Phone only | Phone-first + form + incident queue | service_requests(type=BREAKDOWN) | 5 | ✅ |
| 12 | Sales quotations (EUR, VAT, PDF, approval) | On request | Yes | quotations, quotation_items | 5 | ✅ |
| 12 | Rental bookings, calendar, overlap-proof reservations, returns | On request | Yes | rental_*, equipment_reservations (EXCLUDE) | 5 | ✅ |
| 12 | Online payments (Mollie/Stripe/iDEAL) | — | Optional module, off by default | settings.features | later | ❓ |
| 13 | Holiday oxygen 5-step request + coordination | Text + phone | Full workflow | holiday_requests, destinations, schedules, travel_documents | 5 | ✅ |
| 14 | Fit to Fly page, customs declaration generation (PDF) | Text | CMS + generated PDF from verified device data | travel_documents | 5 | ✅ |
| 15 | Training catalogue, sessions, bookings, attendance, certificates | Text | Yes | training_* (7 tables) | 5 | ✅ |
| 16 | Consultation requests | Lorem ipsum | Form + CRM pipeline | inquiries(type=CONSULTATION) | 5 | ✅ (copy ❓) |
| 17 | Device registration, approval, lifecycle (3 status axes), ownership transfer | Entry only | Full module | devices + history tables | 4 | ✅ |
| 17.5 | QR codes + public scan page + printable labels | — | Random token, non-sensitive view | devices.qr_token | 4 | ✅ |
| 17.6 | Reminders (maintenance, warranty, inspection, rental, document expiry) | — | BullMQ jobs + dedupe | maintenance_schedules, reminder_dispatches | 4 | ✅ |
| 18 | Customer portal + organization accounts (locations, departments, staff) | Entry only | Full portal | organizations, organization_users, … | 4 | ✅ |
| 19 | NL/EN, independent publication, translation editor, completion %, AI drafts | NL only | Yes | *_translations, translation_strings, languages | 2 | ✅🔨 |
| 20 | CMS: rich text (sanitized), blocks, versions, restore, previews, scheduling | WordPress | Yes | pages, page_sections, page_versions | 2 | ✅🔨 |
| 21 | Media library, documents, versioning, private files with signed URLs | WP uploads | Yes | media, media_folders, documents, document_versions | 2 | ✅🔨 |
| 22 | Blog / knowledge centre with medical review | — | Yes | blog_posts, blog_translations | 6 | ✅🔨 |
| 23 | Contact + unified CRM (dedupe, notes, follow-ups, conversion) | Contact page | Yes | customers, inquiries, inquiry_notes | 5 | ✅ |
| 24 | SMTP config, multilingual templates, queue, logs, retries | — | Yes | email_templates(+tr), email_logs | 6 | ✅ |
| 25 | Admin dashboard, sidebar, data-table standards | — | Yes | — | 2→6 | 🔨 |
| 26 | Granular RBAC, MFA, object-level policy | — | Yes | roles, permissions, … | 2 | ✅🔨 |
| 27 | SEO: SSR, hreflang, sitemaps, JSON-LD, redirects, robots | Basic WP | Yes | seo JSON, redirects | 2/6 | ✅🔨 |
| 28 | Analytics (consent-aware, first-party) + operational BI | — | Yes | analytics_events + reports | 6 | ✅🔨 |
| 29 | Optional AI (off by default, human approval) | — | Yes | settings.features.ai | 6 | 🔨 |
| 30 | Global settings, feature flags (brand colours fixed: D40) | — | Yes | settings | 2 | ✅🔨 |
| 31 | Security controls (OWASP ASVS L2 target) | — | Yes | sessions, auth_tokens, audit_logs | all | ✅🔨 |
| 32 | GDPR: consent, DSR workflows, retention, anonymisation | Outdated policy | Yes | consent_records, privacy_requests, retention_policies | 6–7 | ✅🔨 ❓ legal |
| 33 | WCAG 2.2 AA | Unknown | Yes | — | all | 🔨 |
| 38 | Migration + 301 redirects | — | Script + redirect table | redirects, media.source_url | 7 | ✅ |

## 2. Workflow definitions

These are implemented as data in `packages/shared/workflows`. The server rejects any transition not listed, and every transition writes history in the same transaction.

| Workflow | Happy path | Side transitions (permissioned) |
|---|---|---|
| Maintenance / repair | SUBMITTED → UNDER_REVIEW → QUOTATION → CUSTOMER_APPROVAL → SCHEDULED → TECHNICIAN_ASSIGNED → IN_PROGRESS → QUALITY_CHECK → COMPLETED → CLOSED | → CANCELLED from any open state · SCHEDULED ↔ RESCHEDULED · CLOSED → REOPENED → UNDER_REVIEW · UNDER_REVIEW → SCHEDULED (quotation skipped for contract customers, configurable) |
| Breakdown incident | SUBMITTED → ASSESSED → DISPATCHED → ON_SITE → RESOLVED → CLOSED | → REPLACEMENT_ALLOCATED (reserves a unit) · → ESCALATED · → CANCELLED |
| Holiday delivery | SUBMITTED → REQUIREMENTS_REVIEW → AVAILABILITY_CONFIRMED → QUOTATION → ACCEPTED → EQUIPMENT_RESERVED → DELIVERY_SCHEDULED → DELIVERED → COLLECTION → COMPLETED | → DECLINED (destination not covered or no stock) · → CANCELLED. AVAILABILITY_CONFIRMED is **manual only**: never automatic for destinations with `is_covered = false`. |
| Device registration | SUBMITTED → VERIFICATION_PENDING → APPROVED (→ device ACTIVE, QR issued) | → CORRECTION_REQUESTED → SUBMITTED · → REJECTED · approved device: ownership transfer, deactivation (UNAVAILABLE/RETIRED/ARCHIVED) |
| Rental booking | REQUESTED → QUOTED → CONFIRMED (units reserved) → OUT → RETURNED → INSPECTED → CLOSED | REQUESTED → CONFIRMED directly (phone bookings, agreed rates) · → EXTENDED (re-checks overlap) · → CANCELLED (releases reservation) · INSPECTED → DAMAGE_REPORTED |
| Quotation | DRAFT → PENDING_APPROVAL → SENT → ACCEPTED | → DECLINED · → EXPIRED (job at `valid_until`) · SENT → REVISED (new version) |
| Inquiry (CRM) | NEW → IN_PROGRESS → AWAITING_CUSTOMER → RESOLVED → CLOSED | → CONVERTED (to service request / quotation / rental / holiday / training) · → SPAM |
| Training booking | REQUESTED → CONFIRMED → SCHEDULED → ATTENDED → COMPLETED (certificate issuable) | → CANCELLED · ATTENDED → NOT_PASSED |
| Privacy request | RECEIVED → IDENTITY_VERIFIED → IN_PROGRESS → COMPLETED | → REJECTED (with reason) · deadline alert at day 25 |

## 3. Roadmap

The spec's 11–14 weeks assumes a team. The phases below follow spec §39 and the brief's roadmap. Each phase ends with a demo and client sign-off.

| Phase | Scope | Exit criteria |
|---|---|---|
| **1. Discovery & architecture** (this delivery) | Audit, requirements matrix, sitemap, architecture, DB schema + migrations, RBAC matrix, i18n, design system, roadmap, tests | Client reviews docs 01–09 and answers the open questions |
| **2. Website & CMS** | Monorepo, API core (auth, sessions, MFA, RBAC, audit, settings, i18n, media), Next.js public shell, header/footer/menus, homepage builder, CMS pages + versions, translation editor, SEO basics, Coming-Soon mode flag | All static pages editable NL/EN; translation-independence test passes |
| **3. Catalogue & inventory** | Products, categories, manufacturers, attributes, documents, listing/detail/compare, CSV import/export, inventory units, availability modes, asset migration of the 19 products | Catalogue live in staging with migrated photos and manuals |
| **4. Portal & devices** | Customer and organization accounts, device registration + approval, profiles, QR, dashboard, reminders | Isolation tests pass; duplicate-serial test passes |
| **5. Operations** | Service/repair, breakdown, quotations, rentals + calendar, holiday delivery, Fit to Fly/customs, training, consultation, CRM | Every workflow tested end-to-end, including concurrency tests for reservations |
| **6. Communication, SEO, analytics** | Email templates/queue/logs, notifications, reports, analytics, sitemaps, JSON-LD, blog, optional AI | Email delivery tests; Lighthouse and CWV budget met |
| **7. Production readiness** | Security audit, privacy review, accessibility audit, performance, content migration, redirects, docs, CI/CD, deploy | Acceptance criteria (spec §41) signed off |
