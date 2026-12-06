# 02 — System Architecture

> **Update 2026-12-06 (D52):** the Knowledge centre, announcements, redirects, quotations and rentals (with equipment reservations and holiday travel documents) were removed completely, and Reports moved into the Dashboard. Parts of this document that describe those features are kept for history only.

> **Update 2026-12-06 (D48):** there are no customer accounts any more. The customer portal, customer devices (with QR pages and reminders), organizations, notifications and the login history were removed, with their tables. Each request stores the sender's name, e-mail and phone itself. Parts of this document that describe those features are kept for history only.

## 1. Stack decision (deviation from spec §34, documented)

The spec recommends Laravel + Blade. With client agreement we use an equivalent **TypeScript stack**. It keeps every architectural property the spec asks for:

| Concern | Spec recommendation | Chosen | Why it is equivalent or better |
|---|---|---|---|
| Backend | Laravel | **Node.js 24 LTS + Express 5 + TypeScript**, modular monolith | One language across the team. Strict types are shared with the frontend. The Mega Infomatix team already works in Node. |
| ORM / migrations | Eloquent | **Prisma** (versioned SQL migrations) | Typed queries are parameterised by default, so there is no SQL injection surface. Raw SQL is used only through tagged templates. |
| Database | PostgreSQL / MySQL | **MySQL 8.4** (utf8mb4) | Chosen for wide hosting support (D58; PostgreSQL 17 until December 2026). FK and CHECK constraints; a unique functional index keeps one open assignment per unit. |
| Public frontend (SSR) | Blade + Tailwind | **Next.js (App Router) server components** | Public pages are server-rendered or ISR-cached. Real HTML for SEO, hreflang, and JSON-LD. |
| Interactivity | Alpine / Livewire / Vue | React client components, loaded only where needed | Admin and portal are interactive. Public pages ship minimal JS. |
| Styling | Tailwind | **CSS design tokens (CSS custom properties) + CSS Modules** | Tokens come from the DB (admin-configurable branding §4.2) and are injected as CSS variables at render time. |
| Queues / cache | Redis | **Redis + BullMQ** | Email queue, reminders, retries, and idempotency keys (§17.6, §24). |
| File storage | S3-compatible | **S3-compatible** (MinIO locally, EU-region bucket in production) | Public bucket behind the CDN. Private bucket only through short-lived signed URLs (§21). |
| Email | SMTP / provider | **Nodemailer (SMTP) + provider adapter** | Credentials are stored encrypted (AES-256-GCM) and never returned by the API. |
| Web server | Nginx | **Nginx** reverse proxy, TLS termination | — |
| CI/CD | Automated | **GitHub Actions** | Lint, type-check, tests, `npm audit`, build, deploy. |

## 2. High-level architecture

```mermaid
flowchart LR
  subgraph Clients
    P[Public website<br/>Next.js SSR · /nl /en]
    C[Customer portal<br/>Next.js · /nl/klantenportaal]
    A[Admin panel<br/>Next.js · /admin]
  end
  P & C & A -->|HTTPS JSON · cookie session + CSRF| API[API · Express modular monolith]
  API --> PG[(MySQL 8.4)]
  API --> R[(Redis)]
  API --> S3[(S3 storage<br/>public / private buckets)]
  R --> W[Worker · BullMQ<br/>emails · reminders · image processing]
  W --> PG
  W --> SMTP[SMTP / mail provider]
  W --> S3
  CDN[CDN] --> S3
```

All three interfaces share one backend and one database, so there is no duplicated product, translation or customer data (§4 of the brief).

## 3. Repository layout

```
fermeditech/
├── apps/
│   ├── api/                 Express + Prisma (REST API, worker entrypoint)
│   │   ├── prisma/          schema.prisma, migrations/, seed/
│   │   └── src/
│   │       ├── core/        config, db, auth, rbac, audit, errors, i18n, storage, mail, queue
│   │       └── modules/     one folder per business module (below)
│   └── web/                 Next.js (public site, customer portal, admin)
│       └── src/app/
│           ├── [locale]/    public site + portal (server-rendered)
│           └── admin/       admin panel
├── packages/
│   └── shared/              Zod schemas, workflow definitions, permission keys, types
├── docs/                    this documentation
└── docker-compose.yml       Postgres, Redis, MinIO, Mailpit for local development
```

## 4. Backend modules

Each module owns its routes, service layer, validation schemas and permission checks. No module touches another module's tables directly; it calls that module's service.

| Module | Responsibility | Spec |
|---|---|---|
| `identity` | Users, sessions, MFA (TOTP), email verification, password reset | §31 |
| `access` | Roles, permissions, organization membership, object-level policy | §26 |
| `organizations` | Organizations, locations, departments | §18 |
| `localization` | Languages, UI translation strings, translation status | §19 |
| `cms` | Pages, sections/blocks, versions, menus, banners, FAQs, testimonials, partners, announcements | §5–7, §20 |
| `catalogue` | Products, translations, categories, manufacturers, attributes, documents, relations | §8 |
| `inventory` | Warehouses, physical units, stock movements, availability derivation | §9 |
| `devices` | Customer device registrations, lifecycle, ownership history, QR codes | §17 |
| `service` | Maintenance/repair requests, breakdown incidents, technicians, appointments, reports | §10–11 |
| `sales` | Sales inquiries, quotations, items, VAT | §12 |
| `rental` | Rental requests, bookings, reservations (overlap-proof), returns | §12 |
| `holiday` | Holiday requests, destinations, delivery/collection schedules, travel documents | §13–14 |
| `training` | Courses, sessions, trainers, bookings, participants, certificates | §15 |
| `crm` | Unified inquiries, notes, follow-ups, customer matching (dedupe) | §16, §23 |
| `media` | Media library, documents, versions, usage tracking, signed URLs | §21 |
| `blog` | Articles, categories, tags, authors, reviews | §22 |
| `comms` | Email templates (per locale), email queue, email logs, notifications | §24 |
| `seo` | SEO metadata, redirects, sitemap, robots | §27 |
| `analytics` | First-party, consent-aware page/event metrics, operational reports | §28 |
| `privacy` | Consent records, data-subject requests, retention jobs | §32 |
| `settings` | Global settings, branding tokens, feature flags | §30 |
| `ai` (optional) | Provider adapter, translation/SEO drafts, human approval. Disabled by default. | §29 |

## 5. Cross-cutting design rules

1. **Authorization in the service layer.** Every service method receives an `actor` and calls `authorize(actor, action, resource)` before reading or writing. Organization isolation is applied as a mandatory query scope (`where: { organizationId: actor.orgId }`) for customer roles. Hidden buttons are cosmetic only.
2. **Workflows as data.** Each workflow (service, breakdown, holiday, device registration, rental, quotation) is a state machine in `packages/shared/workflows`. The API rejects any transition the definition does not allow. It checks the actor's permission per transition and writes a `*_status_history` row in the same transaction.
3. **Non-guessable public identifiers.** Primary keys are UUIDv7. Customer-facing references (`SRV-2026-000123`) come from per-type sequences and are not used for authorization. QR codes carry a random 128-bit token, not the device ID.
4. **Sessions, not localStorage tokens.** HttpOnly, Secure, SameSite=Lax session cookies with a rotating session ID. Double-submit CSRF token on state-changing requests. Admin sessions use shorter idle timeouts plus mandatory TOTP MFA.
5. **Audit everything privileged.** `audit_logs` records actor, action, entity, before/after diff (with sensitive fields redacted), IP and user agent.
6. **Soft delete + archive** for business records. Hard delete only through privacy erasure jobs that anonymise and preserve legally required records.
7. **Feature flags fail closed.** Disabling a module hides its public entry points and blocks new submissions. Existing records stay readable to admins and are never deleted (§30).
8. **No business content in code.** All labels, page copy, menus, emails and form labels come from the DB per locale (§42). The code holds only translation keys and a minimal fallback bundle for system errors.
