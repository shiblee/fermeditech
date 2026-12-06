# 03 — Database Architecture

> **Update 2026-12-06 (D58):** the database is now **MySQL 8.4** (utf8mb4, collation `utf8mb4_0900_ai_ci`). The PostgreSQL migrations were replaced by one starting migration, `20261207000000_init_mysql`. PostgreSQL-specific parts below (citext, `EXCLUDE USING gist`, partial indexes, `jsonb`) are history: see D58 for what replaced them.

> **Update 2026-12-06 (D52):** the Knowledge centre, announcements, redirects, quotations and rentals (with equipment reservations and holiday travel documents) were removed completely, and Reports moved into the Dashboard. Parts of this document that describe those features are kept for history only.

> **Update 2026-12-06 (D48):** there are no customer accounts any more. The customer portal, customer devices (with QR pages and reminders), organizations, notifications and the login history were removed, with their tables. Each request stores the sender's name, e-mail and phone itself. Parts of this document that describe those features are kept for history only.

- **Source of truth:** [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma)
- **Migrations:** [`apps/api/prisma/migrations/`](../apps/api/prisma/migrations/), applied and verified on PostgreSQL 17 (89 tables)

## 1. Conventions

| Rule | Implementation |
|---|---|
| Primary keys | UUIDv7 (time-ordered, non-guessable). Audit and analytics tables use `bigserial` for write speed. |
| Naming | `snake_case` tables and columns (`@@map`/`@map`). Models are PascalCase in code. |
| Timestamps | `created_at` and `updated_at` everywhere. `deleted_at` / `archived_at` for soft delete. |
| Actor references | `updated_by`, `created_by`, `actor_id`, `reviewed_by`, `approved_by` on editable and auditable rows. |
| Translations | `<entity>_translations` with **unique (entity_id, locale)** and **unique (locale, slug)**. Language-neutral data (serials, quantities, measurements, flags) stays on the parent row. |
| Money | Integer cents plus `currency` (EUR). VAT rates in basis points (2100 = 21 %). |
| Emails | `citext`, so uniqueness ignores case. |
| Workflow status | `status` text column validated by the shared state machine, plus an append-only `*_status_history` table. |
| Publication | `PublicationStatus` (DRAFT, IN_REVIEW, SCHEDULED, PUBLISHED, ARCHIVED) set **per translation**, so publishing NL never touches EN. |

## 2. Integrity constraints that enforce business rules

| Rule (spec) | Constraint |
|---|---|
| No overlapping device reservations (§12) | `EXCLUDE USING gist (unit_id WITH =, tsrange(starts_at, ends_at) WITH &&) WHERE released_at IS NULL`. **Tested:** an overlapping insert is rejected. |
| Duplicate serial numbers (§17.2) | `UNIQUE (manufacturer_name, serial_normalized)` on `devices`; `UNIQUE (product_id, serial_number)` on `inventory_units` |
| Localized URL uniqueness (§19.4) | `UNIQUE (locale, slug)` on every translation table |
| One translation per locale (§19.4) | `UNIQUE (entity_id, locale)` |
| Customer details (D48) | No `customers` table: each request keeps `contact_name`, `contact_email` (citext) and `contact_phone`. Privacy export and erasure find a person by e-mail across all request tables. |
| No duplicate reminder emails (§17.6) | `UNIQUE dedupe_key` on `reminder_dispatches`; `UNIQUE idempotency_key` on `email_logs` |
| Referenced files cannot be deleted (§21) | `ON DELETE RESTRICT` from `document_versions` to `media`, plus `usage_count` |
| Testimonials need consent (§7.7) | `consent_at NOT NULL` |
| Training certificate only after approval (§15) | `approved_by NOT NULL` on `training_certificates`, issued by the service only when `passed_at` is set |

## 3. Entity-relationship overview

The full schema has 89 tables. The diagram shows the core relationships per domain.

```mermaid
erDiagram
  users ||--o{ user_roles : has
  roles ||--o{ user_roles : grants
  roles ||--o{ role_permissions : has
  permissions ||--o{ role_permissions : in
  users ||--o{ organization_users : member
  organizations ||--o{ organization_users : has
  organizations ||--o{ organization_locations : has
  organization_locations ||--o{ departments : has
  users ||--o| customers : "is (portal)"
  organizations ||--o{ customers : groups

  pages ||--o{ page_translations : "per locale"
  page_translations ||--o{ page_sections : ordered
  page_translations ||--o{ page_versions : history
  menus ||--o{ menu_items : has
  menu_items ||--o{ menu_item_translations : "per locale"

  manufacturers ||--o{ products : makes
  categories ||--o{ products : contains
  categories ||--o{ category_translations : "per locale"
  products ||--o{ product_translations : "per locale"
  products ||--o{ product_images : has
  products ||--o{ product_documents : has
  documents ||--o{ product_documents : linked
  documents ||--o{ document_versions : versions
  media ||--o{ document_versions : file
  products ||--o{ product_attribute_values : specs
  product_attributes ||--o{ product_attribute_values : defines

  products ||--o{ inventory_units : "physical stock"
  warehouses ||--o{ inventory_units : stores
  inventory_units ||--o{ stock_movements : moves
  inventory_units ||--o{ equipment_reservations : "booked (no overlap)"

  customers ||--o{ devices : owns
  products |o--o{ devices : "model of"
  devices ||--o{ device_status_history : timeline
  devices ||--o{ device_ownership_history : transfers
  devices ||--o{ maintenance_schedules : due

  customers ||--o{ service_requests : raises
  devices |o--o{ service_requests : concerns
  service_requests ||--o{ technician_assignments : assigned
  technicians ||--o{ technician_assignments : works
  service_requests ||--o{ appointments : scheduled
  service_requests ||--o{ service_status_history : workflow
  service_requests ||--o{ service_reports : reports

  customers ||--o{ quotations : receives
  quotations ||--o{ quotation_items : lines
  customers ||--o{ rental_bookings : books
  rental_bookings ||--o{ rental_items : items
  rental_bookings ||--o{ rental_returns : returns

  customers ||--o{ holiday_requests : requests
  holiday_requests ||--o{ delivery_schedules : "delivery/collection"
  holiday_requests ||--o{ travel_documents : "private docs"

  training_courses ||--o{ training_translations : "per locale"
  training_courses ||--o{ training_sessions : runs
  training_sessions ||--o{ training_bookings : booked
  training_bookings ||--o{ participants : includes
  participants ||--o| training_certificates : earns

  customers ||--o{ inquiries : submits
  inquiries ||--o{ inquiry_notes : history
  inquiries ||--o{ inquiry_attachments : files
```

## 4. Mapping to spec §35 entity groups

| Spec group | Tables |
|---|---|
| Identity & access | users (admins only), sessions, auth_tokens, audit_logs |
| Localization & CMS | languages, translation_strings, settings, setting_translations, pages, page_translations, page_sections, page_versions, menus, menu_items, menu_item_translations, announcements, faqs, faq_translations, testimonials, partners |
| Products | manufacturers, categories, category_translations, products, product_translations, product_images, product_documents, product_attributes, product_attribute_values, product_relationships |
| Equipment & inventory | warehouses, inventory_units, stock_movements, equipment_reservations, devices, device_status_history, device_ownership_history, maintenance_schedules, reminder_dispatches |
| Services | technicians, service_requests, technician_assignments, appointments, service_status_history, service_reports (checklists stored as validated JSON on the request) |
| Sales & rentals | quotations, quotation_items, rental_bookings, rental_items, rental_returns, equipment_reservations |
| Holiday delivery | service_destinations, holiday_requests, delivery_schedules, travel_documents |
| Training | training_courses, training_translations, trainers, training_sessions, training_bookings, participants, training_certificates |
| Content & communication | media_folders, media, documents, document_versions, blog_posts, blog_translations, inquiries, inquiry_notes, inquiry_attachments, reference_counters, email_templates, email_template_translations, email_logs, notifications |
| Privacy & SEO | consent_records, privacy_requests, retention_policies, redirects, analytics_events (SEO metadata lives on each translation as validated `seo` JSON) |

## 5. Deliberate simplifications (revisit if needed)

- **Single service-request table.** Maintenance, repair, breakdown, installation and inspection share `service_requests`, distinguished by `type`. Each type has its own workflow definition. This avoids five near-identical tables.
- **SEO metadata** is a validated JSON column on each translation rather than a separate `seo_metadata` table. Every SEO field is always read together with its translation.
- **Sales inquiries** are `inquiries` with `type = SALES_QUOTE`. They convert into `quotations`.
