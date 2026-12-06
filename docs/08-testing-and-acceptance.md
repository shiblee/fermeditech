# 08 — Testing Strategy & Acceptance Criteria

> **Update 2026-12-06 (D52):** the Knowledge centre, announcements, redirects, quotations and rentals (with equipment reservations and holiday travel documents) were removed completely, and Reports moved into the Dashboard. Parts of this document that describe those features are kept for history only.

> **Update 2026-12-06 (D48):** there are no customer accounts any more. The customer portal, customer devices (with QR pages and reminders), organizations, notifications and the login history were removed, with their tables. Each request stores the sender's name, e-mail and phone itself. Parts of this document that describe those features are kept for history only.

## 1. Test layers and tools

| Layer | Tool | Runs |
|---|---|---|
| Unit (services, workflows, permission resolver, validators, contrast checker, slug/i18n utils) | Vitest | every commit |
| Integration / API (real PostgreSQL in a container, migrations applied, transactional fixtures) | Vitest + Supertest + Testcontainers | every commit |
| End-to-end (public site, portal, admin, both languages) | Playwright: Chromium, WebKit, Firefox, and mobile viewports | every PR + nightly |
| Accessibility | axe-core in Playwright on every route + manual screen-reader pass (NVDA, VoiceOver) per phase | every PR + per phase |
| Performance | Lighthouse CI budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT budget), plus real-user CWV after launch | every PR |
| Security | `npm audit` / Dependabot, Semgrep SAST, OWASP ZAP baseline against staging, manual authz review | every PR + per phase |
| Backup/restore | Scripted `pg_dump` → restore into a fresh instance → row-count and checksum comparison | monthly + before go-live |

## 2. Mandatory test cases (spec §37)

| Area | Test |
|---|---|
| Authentication | Login, lockout after N failures, email verification required, reset token single-use and expiring, session expiry, MFA enforced for staff |
| Authorization | For every admin endpoint × every role: allowed or denied exactly per [04-roles-permissions](04-roles-permissions.md). The matrix test is generated from the shared permission definition. |
| Organization isolation | For every portal endpoint: customer A requesting B's devices, requests, documents and quotations by ID gets **404** (not 403, to avoid confirming that the record exists) |
| File access | Private media unreachable without a signed URL; a signed URL expires; a public URL never resolves a private key |
| Device registration | Full workflow; QR issued only on approval; public QR page shows no customer data |
| Duplicate serial | Same manufacturer + serial with formatting variants (`AB-12 34` vs `ab1234`) is rejected |
| Rental concurrency | 20 parallel bookings for the same unit and overlapping dates: exactly one succeeds (DB exclusion constraint) |
| Service workflow | Every allowed transition succeeds; every disallowed transition gets 409; history row written; role-restricted transitions denied |
| Multilingual | Every public route renders in NL and EN; switcher keeps the entity and the query; hreflang only for published translations |
| Translation independence | Publishing or editing NL leaves EN rows byte-identical, and the reverse |
| Legal/medical fallback | An unpublished EN legal page returns 404 with an NL link, and never NL content under `/en` |
| Email | Template renders in both locales; variables outside the allow-list are rejected; idempotency key prevents a double send; retry on SMTP failure; log written |
| CMS | Section add/reorder/hide/schedule; version restore; sanitizer strips `<script>`, `on*=` and `javascript:` URLs |
| SEO | Titles/meta/canonical per page; sitemap includes only published URLs; private routes `noindex`; redirects return 301 |
| Every interactive element | Playwright crawl: every link resolves (no 404), every button has a handler, every form submits and shows success/error |

## 3. Definition of done (per feature)

A feature is done only when **all** of these hold:

1. API + DB + UI workflow verified end-to-end in both languages.
2. Permission checks covered by tests, including object-level checks.
3. axe passes with no serious or critical issues, and keyboard-only use works.
4. Loading, empty, error and success states exist.
5. Audit log entries are written for privileged actions.
6. Docs are updated (API reference, admin manual section).

## 4. Final acceptance (spec §41)

The client signs off on each §41 criterion against the evidence above. Phase 7 delivers a test report, a security checklist, an accessibility statement draft and a performance report.
