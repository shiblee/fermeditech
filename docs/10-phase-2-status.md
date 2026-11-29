# 10 — Phase 2 Status: Website, CMS & Multilingual System

Status date: 2026-11-29.

## 1. Delivered

### API (`apps/api`)

| Area | What works |
|---|---|
| Authentication | Cookie sessions (HttpOnly, SameSite=Lax; only the SHA-256 of the token is stored) · argon2 password hashing · per-account lockout (5 failures → 15 min) · per-IP rate limits · constant-time response for unknown e-mail addresses · session rotation on login · staff idle timeout of 30 min and a 12 h maximum session · password change signs out other sessions |
| MFA | TOTP enrolment with QR code. The secret is stored AES-256-GCM encrypted. MFA is mandatory for every staff role: the admin API returns `MFA_SETUP_REQUIRED` / `MFA_REQUIRED` until it is passed. Admins can reset MFA for a user who lost their phone. |
| CSRF | Origin check on every state-changing request, plus a per-session token in the `X-CSRF-Token` header |
| RBAC | 18 seeded roles (docs/04). Permissions are checked on every admin route by the API. Super Admin is immutable, and the last Super Admin cannot remove their own access. A role editor (matrix) is included. |
| Audit log | Every privileged change: actor, action, record, before/after, IP and user agent. Secrets are redacted. |
| CMS | Pages with independent NL/EN translations · 9 validated section types · rich-text sanitizer (allow-list) · publication workflow (draft → review → scheduled/published → archived) · medical/legal review gate (approval must post-date the last change) · version history with restore · slug-collision protection · soft delete that frees the slugs |
| Menus | 6 menus. Items link to pages, routes or external links, with labels per language. Items whose page is not live in a language are hidden automatically. |
| Settings | Company, address, contact numbers, per-language texts, social links, feature flags. Brand colours are rejected unless every text pairing meets WCAG 2.2 AA. |
| Media | Upload with content sniffing (not trusting the file name or type) · images re-encoded (EXIF/GPS stripped) · WebP variants at 480/960/1600 px · per-language alt text · deleting a file that is in use is blocked · private files only through signed URLs that expire after 5 minutes |
| i18n | Languages table (enable/disable, default, order) · UI strings with fallback to the default language · completeness reporting |
| Public endpoints | Site bundle (settings, menus, announcements, strings, system page paths) · page lookup · sitemap data · 404 responses that list the other-language versions |

### Website (`apps/web`, server-rendered)

- `/` redirects by saved preference, then the browser language, then Dutch. `/nl/...` and `/en/...` use localized slugs.
- The language switcher keeps the visitor on the corresponding page and preserves the query string.
- **SEO:** `<html lang>` per language, canonical URLs, hreflang only for published translations (plus `x-default`), Open Graph tags, Organization and BreadcrumbList JSON-LD, XML sitemap with alternates, and `robots.txt`.
- **Header:** utility bar, mega-menu (disclosure pattern, keyboard and Esc support), "Request a service" and a red 24/7 call button. Mobile has a sticky call bar.
- **Accessibility:** skip link, visible focus, 44 px or larger targets, reduced-motion support, no autoplaying hero, and a medical-emergency (112) notice on breakdown content.
- **Security:** CSP with a per-request nonce (`strict-dynamic`), self-hosted fonts (no Google requests), nosniff, Referrer-Policy and Permissions-Policy.
- **Coming Soon mode:** a feature flag. Visitors see a holding page with the emergency number, while signed-in staff see the full site.
- **Admin panel:** login with MFA enrolment, dashboard, pages list and editor (homepage builder with drag-and-drop and ↑↓ ordering, scheduling, SEO, versions, review), menus, announcements, media library, translations, languages, settings, users, roles and audit log.

### Seeded content (facts from fermeditech.nl only)

| Status | Pages (NL + EN) |
|---|---|
| **Published** | Home, Onze diensten, Onderhoud en reparatie, 24/7 Storingsdienst, Verkoop en verhuur, Trainingen, Vakantielevering, Certificaten, Contact |
| **In review** (medical gate) | Fit to Fly, MDR-regelgeving |
| **Draft** (waiting for client copy, docs/09 Q1–Q2) | Over ons, Advies op maat, Ondersteuning, Sport en welzijn, Algemene voorwaarden, Privacybeleid, Cookiebeleid |

## 2. Verification performed

| Check | Result |
|---|---|
| `packages/shared` unit tests | 12/12 pass (permissions, workflows, contrast, block validation, slugs) |
| API integration tests (real PostgreSQL) | 14/14 pass, also on repeat runs: lockout, account enumeration, CSRF, cross-origin, MFA gating, translator/editor permissions, **NL save leaves EN byte-identical**, no wrong-language serving, menu hiding, slug conflicts, review gate, XSS sanitization, colour guard, version restore |
| Browser run (Playwright, Chromium) | Login → MFA → dashboard → every admin screen loads with no JS errors. A homepage edit was saved and appeared on the public site. Version restore worked after the fix below. The colour guard blocks a pale primary colour. |
| Type-check | API and web pass `tsc --noEmit` |
| Production build | `next build` succeeds |
| Bug found and fixed during verification | Restoring a version whose snapshot had a `null` summary failed validation. The snapshot is now normalised and covered by a test. |

## 3. Known limitations (by design for this phase)

| Item | Plan |
|---|---|
| A live page can be edited only by users with publish permission (changes go live on save). There is no separate draft of a live page yet. | Staged edits of live content in phase 6 |
| No e-mail yet: no password-reset or verification e-mails. Staff accounts are created by an admin with an initial password. | E-mail module in phase 6; customer accounts in phase 4 |
| Files are stored on local disk. Malware scanning is not configured (`scan_status = SKIPPED`). Images get WebP variants only, no AVIF. | S3 adapter and ClamAV in phase 7 |
| Admin interface is in English only | Admin UI language setting in phase 6 |
| Scheduled publication is evaluated when the page is read (no job queue yet). Public pages are cached for up to 15 seconds. | Redis/BullMQ and on-demand revalidation in phase 6 |
| `npm audit`: 3 high findings in the Prisma CLI's `effect` dependency (development tool only, not in the runtime) | Re-check on the next Prisma release |
| Hero uses an abstract illustration because no product photos have been imported yet | Product and asset import in phase 3 |
