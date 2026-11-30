# 09 — Decisions, Assumptions & Open Questions

## 1. Decisions made

| # | Decision | Rationale | Date |
|---|---|---|---|
| D1 | Stack: Node.js + Express + TypeScript + Prisma + **PostgreSQL 17** + **Next.js** SSR (instead of Laravel) | Agreed with Mega Infomatix. The team works in Node. Meets every §34 property (see 02-architecture §1). | 2026-11-29 |
| D2 | Default language **Dutch**, English second, configurable | Spec §19 | 2026-11-29 |
| D3 | **Quotation-based** sales and rental. Online payment is an optional module, off by default. | Spec §12 + medical sale restrictions | 2026-11-29 |
| D4 | Currency EUR. VAT rates configurable (not hard-coded 21 %/9 %). | Medical aids may have special VAT treatment, which the client's accountant must confirm | 2026-11-29 |
| D5 | Reference-site product photos and manuals **may be reused** (client authorization confirmed via Mega Infomatix). Imported with `source_url` provenance. | — | 2026-11-29 |
| D6 | Imported products start as **DRAFT + needs_verification**, with no technical specifications | Spec §8.2, §8.4: no invented specs | 2026-11-29 |
| D7 | One `service_requests` table for maintenance, repair, breakdown, installation and inspection, with per-type workflows | Avoids duplicated tables; see 03-database §5 | 2026-11-29 |
| D8 | Session cookies + CSRF instead of JWT in localStorage | Spec §31 (secure session cookies, CSRF) | 2026-11-29 |
| D9 | Self-hosted fonts and first-party analytics by default | GDPR: no third-party transfer without consent | 2026-11-29 |
| D10 | Local development DB: PostgreSQL 17 on **port 5434** | This machine already runs other PostgreSQL instances on 5432/5433 | 2026-11-29 |
| D11 | Local ports: API **4000**, website **3100** | 3000/5000/5050 are used by other software on this machine | 2026-11-29 |
| D12 | One Next.js app serves the public site, the admin (`/admin`) and later the portal; the browser reaches the API through same-origin rewrites | First-party cookies, one deployment, shared design tokens | 2026-11-29 |
| D13 | Page-builder content is stored per language (sections belong to a translation) | NL and EN can differ in structure as well as text; "copy sections from NL" helps translators | 2026-11-29 |
| D15 | Publishing a product requires a recorded verification (`needs_verification = false`) by `products.approve`. Withdrawing verification unpublishes all languages. | Spec §8.2/§8.4: no unverified medical-device data online | 2026-11-30 |
| D16 | Specification values are public only when verified against a named source document | Spec §8.4: no invented specifications | 2026-11-30 |
| D17 | PDF uploads up to 50 MB (images 15 MB) | Manufacturer manuals exceed 15 MB | 2026-11-30 |
| D18 | The API triggers web-cache revalidation after admin changes (shared secret) | Admins see their changes immediately | 2026-11-30 |
| D19 | Quote/rental/maintenance buttons use a pre-filled e-mail until the request forms exist (phase 5) | No dead buttons in the meantime | 2026-11-30 |
| D20 | Brand palette taken from the client's logo: logo blue #2890BA (tech/accents, logo), text-safe blue #1E7395 (buttons/links, 5.33:1), navy #0A2A3F, logo red #D6323B (accent, 24/7 button, highlights; 4.8:1). Logo rendered as a bold wordmark "Fer·medi·tech" in these colours until vector logo files are supplied (Q4). | Client request, 2026-11-30; replaces the palette proposed in the brief | 2026-11-30 |
| D21 | Contact form, map and partner logos (client request 2026-11-30). Form fields follow the old site plus a required privacy acknowledgement; inquiries go to Admin → Inquiries with reference numbers. The map is OpenStreetMap, loaded only after the visitor clicks (no third-party request before consent). Partner logos are admin-managed and shown on the homepage, the contact page and as a strip above the footer on every other page (switchable). The "GECERTIFICEERD" line under two reference logos was cropped off until certificates are supplied (Q3). | Client request; spec §7.7, §23, §32 | 2026-11-30 |
| D22 | Background jobs (e-mail queue, reminders) run in the API process with a PostgreSQL advisory lock per job; all jobs are idempotent | No extra infrastructure (Redis) needed at this scale; safe with several API instances | 2026-11-30 |
| D23 | The e-mail module was brought forward from phase 6: the portal needs verification and password reset. Development without SMTP writes `.eml` files instead of sending | Spec §18, §24 | 2026-11-30 |
| D24 | The customer portal lives at `/portal` (not per-language URLs), with an NL/EN switch; the QR page is `/d/<token>` | The portal is not indexed; a printed QR code must work in any language | 2026-11-30 |
| D25 | Rentals can be confirmed directly from Requested (phone bookings, agreed rates); the quotation step stays available | Matches practice; units are still only reserved at confirmation | 2026-12-01 |
| D26 | Training bookings are confirmed automatically while seats last, otherwise waitlisted; seats are allocated under a per-session database lock | Instant confirmation for customers without risk of overbooking | 2026-12-01 |
| D27 | Travel documents are generated only from the reserved units' verified catalogue and serial data; customers do not upload health documents (pending Q10) | Spec §14; data minimisation for special-category data | 2026-12-01 |
| D28 | Quotation PDFs are frozen in private storage when sent; customer links are random tokens, retired on revision | The customer's copy never changes; no guessable URLs | 2026-12-01 |
| D29 | Feature switches for rental, holiday and training requests stay off by default in a fresh install; the admin turns them on in Settings → Features | Nothing goes live before the client has checked content and rules | 2026-12-01 |
| D30 | Analytics without cookies or IP storage: a per-day keyed hash identifies a visitor; collection only after consent; DNT/GPC honoured | Data minimisation; consent banner stays simple (accept/decline) | 2026-12-03 |
| D31 | Live pages are never edited in place: edits are staged and published by a publisher | Editors can work on live content without risk; medical/legal review applies to the change | 2026-12-03 |
| D32 | Erasure is anonymisation; quotations and device service history are kept without identifying the person | Art. 17(3)(b) legal obligations (accounting, medical device traceability) | 2026-12-03 |
| D33 | AI translation uses Claude Opus 5.5 with structured output and server-side refusal fallback; only human-readable strings are sent; results are drafts only | Spec §29: optional, human approval, no automatic publication | 2026-12-03 |
| D14 | Integration tests never reset a database; they apply migrations to `*_test` and reset only their own fixtures | Safety: no destructive database commands from tooling | 2026-11-29 |

## 2. Assumptions (to be confirmed)

| # | Assumption | Impact if wrong |
|---|---|---|
| A1 | Hosting in an EU region (for example AWS eu-central-1 / Hetzner / TransIP) with S3-compatible storage | Data-transfer safeguards needed |
| A2 | Admin users ≤ 30, portal customers in the low thousands for the first years | Sizing only |
| A3 | Existing customer and device records will be supplied as a CSV/Excel export (the old portal at `/clients/` was not audited) | Import tooling scope |
| A4 | Technicians work from the admin panel on mobile (responsive). No native app in scope. | Scope |

## 3. Open questions for Fermeditech (blocking content or business rules)

| # | Question | Blocks |
|---|---|---|
| Q1 | Approved copy for **Over ons**, **Advies op maat** and **Ondersteuning** (the current pages are missing or Lorem ipsum) | Phase 2 content |
| Q2 | **Algemene voorwaarden**, **huurvoorwaarden**, **cookiebeleid**, and an updated **privacy policy** (the current one cites the repealed Wbp). Who is the legal reviewer? | Phase 2 legal pages, go-live |
| Q3 | Copies and scope of the **NEN 3140 / ISO 9001** certificates mentioned on the homepage, plus any manufacturer service authorizations | Certificates page, trust section |
| Q4 | KvK number, VAT number, social media URLs, logo source files (SVG) | Footer, structured data |
| Q5 | Breakdown service: any **response-time commitment** and **coverage regions** we may publish? Out-of-hours escalation contacts? | §11 page copy, escalation rules |
| Q6 | Holiday delivery: list of **countries/regions** served, and partners abroad; standard lead time (the site says plan 2–4 weeks ahead) | Destinations table, form rules |
| Q7 | Verified product data: categories for items marked "(verify)", exact model names (for example Invacare Perfecto2 V vs "Invacare"), which products are **for sale**, **for rental**, or both | Product publication |
| Q8 | Maintenance intervals per device type (for reminders) and the quotation validity period | Reminder jobs, quotations |
| Q9 | Training: course list, durations, group sizes, pricing model, certificate wording | Training catalogue |
| Q10 | Should health-related documents (Fit to Fly declarations) be **uploaded** at all, or only confirmed by checkbox? If uploaded: retention period and lawful basis (explicit consent, art. 9(2)(a) GDPR) | §13 step 4, retention policy |
| Q11 | Who holds the **Medical Content Reviewer** role (it must be a qualified person)? | Publishing of Fit to Fly, MDR, safety content |
| Q12 | Mail provider and sender domains (SPF/DKIM/DMARC on fermeditech.nl) | Phase 6 |
| Q13 | Old portal (`/clients/`): what does it do today, and does data need migrating? | Phase 4 scope |
| Q14 | Should the public site stay in **Coming Soon mode** at launch of staging, and who can preview? | Phase 2 feature flag |

## 4. Risks

| Risk | Mitigation |
|---|---|
| Medical/regulatory claims published without review | Publish gate requires the reviewer's `approve` for tagged content (04 §3 note 2) |
| Scope size vs. timeline | Phase gates with client sign-off; optional modules (payments, AI, newsletter) behind flags |
| Special-category health data | Data minimization (checkbox before upload), private bucket, restricted roles, retention jobs, DPIA recommended before go-live |
| SEO loss during migration | Redirect map from the audit, Search Console monitoring for 8 weeks after launch |
