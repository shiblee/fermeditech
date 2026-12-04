# 17 — Manufacturer module and sign-up e-mails

Status: built, tested (API, permission matrix, browser accessibility tests). Not yet committed.

## 1. Sign-up e-mails

A new customer gets two e-mails:

1. **Confirm your e-mail address** (`auth.verify_email`, link valid 48 hours). Sent on registration and from "Send again".
2. **Welcome — your account is active** (`auth.welcome`). Sent once, right after the address is confirmed (also when the address is confirmed through a password reset). Idempotency key `auth.welcome:<userId>`, so it is never sent twice.

Both texts are editable under Admin → E-mail templates (NL and EN).

**Why no e-mail arrived in development:** without `SMTP_URL`, e-mails are not sent but saved as `.eml` files in `apps/api/storage/mail-outbox`. Admin → E-mail logs shows every e-mail and its status. To send real e-mail while testing, set `SMTP_URL` and `MAIL_FROM` in `apps/api/.env` (see `.env.example` for the Gmail format) and restart the API. Never commit the password.

## 2. What the module does

| Who | Can |
|---|---|
| Staff with `inventory.assign` (Inventory Manager, Super Admin) | Assign an available unit (by serial number) to one customer, set or change the expected return date, register the return with its condition |
| Staff with `inventory.edit` | Send a note about a unit to the manufacturer |
| Staff with `inventory.view` | See assignments, the complete history of every unit and product, warning signs, AI analysis and questions |
| Staff with `manufacturers.manage` (Product Manager, Super Admin) | Invite manufacturer accounts, resend invitations, deactivate accounts |
| Staff with `manufacturers.edit` | Set the manufacturer's notification address, e-mail language and weekly report |
| Manufacturer accounts | Sign in at `/manufacturer`, see only their own products and units, the history of each unit, AI analysis and questions; change e-mail language and weekly report |

Manufacturers **cannot register**. Staff invite them (Admin → Manufacturers → Portal access); the invitation link (7 days) lets them choose a password.

Where to find it in the admin panel:

- **Products → Assignments & history**: overview, overdue returns, units with warning signs, latest activity, "Ask about your equipment".
- **Product page → "Units & assign to customer"** and the product list link "Units, assignments & history": every unit of the product, with an Assign / Return button per unit.
- **Inventory → "Assign / history"** per unit.
- **Unit page**: assign, register return, change return date, note to manufacturer, statistics, warning signs, AI analysis, assignments table, timeline (with "manufacturer notified"), stock movements.

## 3. Rules

- One open assignment per unit (database: partial unique index `unit_assignments_one_open`). A second assignment gets 409.
- Only `AVAILABLE` units can be assigned, and not while a rental/holiday reservation that has not ended is on the unit.
- While assigned, the unit's condition is `ASSIGNED`; it cannot be changed by hand (register the return instead), and `ASSIGNED` cannot be set by hand.
- Return condition: available, needs maintenance, or damaged. Product availability is recalculated.
- Every change is a **unit event** (`unit_events`): received into stock, assigned, returned, status changed (including rental out/return/inspection), moved between warehouses, note, expected return date changed.
- Every event is e-mailed to the manufacturer (`manufacturer.activity`): to the notification address and every active portal account. Sent right after the change; a job every 2 minutes sends anything missed. One e-mail per event and recipient (idempotency key).
- Weekly report (`manufacturer.digest`), per manufacturer that wants it and has units; job runs hourly and sends once per 7 days.

## 4. Privacy

- Manufacturers see a customer only as a **reference** (`CUS-2026-000042`, created on first assignment) and **city**. Never the name, address, phone, e-mail or staff notes.
- Staff notes on an assignment and on the return stay internal. Only "Note to manufacturer" is shared, with a warning not to include personal or health information.
- Event data stored for manufacturers holds no names or addresses (tests check this for e-mails, the portal and AI prompts).
- The AI receives the same manufacturer-safe facts (serial numbers, references, city, dates, conditions).

## 5. AI ("artificial intelligence")

Off unless **Settings → Features → AI assistance** is on and `ANTHROPIC_API_KEY` is set (model `claude-opus-5-5`, structured JSON output). Without it, everything works; the AI parts are simply hidden or left out.

| Feature | Where |
|---|---|
| Smart activity e-mails: a short insight in each activity e-mail (e.g. "third return in four months") | Manufacturer e-mails |
| History summary with risks and suggested next steps | Unit page, product page (admin and manufacturer), fleet overview (manufacturer) |
| Plain-language questions ("Which units came back damaged this year?") | Admin: all units, or one product. Manufacturer: own units only |
| Weekly analysis in the weekly report | Manufacturer e-mail |

Warning signs are **calculated, not guessed** (the AI explains them): returned 3+ times in 180 days, 2+ assignments ending within 14 days, 2+ returns needing maintenance or damaged in a year, overdue return, available but unused for 90+ days.

AI requests are limited to 10 per minute per user. If the AI fails, e-mails are still sent without the insight.

## 6. Technical notes

- Tables: `unit_assignments`, `unit_events`; new columns `users.manufacturer_id`, `customers.reference`, `manufacturers.notification_email / notify_locale / weekly_digest / last_digest_at`. Migrations `20261205090000_phase8_manufacturer_assignments`, `20261205090100_phase8_assignment_constraints` (also a check that a user is a manufacturer account exactly when it has a manufacturer).
- API: `/api/admin/assignments/*`, `/api/admin/manufacturers/:id/accounts|notifications`, `/api/manufacturer/*` (manufacturer accounts only), `/api/auth/account-invite/accept`. Password-reset links for manufacturer accounts go to `/manufacturer/reset-password`.
- Code: `apps/api/src/modules/units/` (service and routes), `apps/api/src/modules/ai/client.ts` (shared AI helper with a test stub), web `app/admin/(panel)/assignments/`, `app/manufacturer/`, `components/units/UnitViews.tsx`.
- Tests: `apps/api/test/units.test.ts`; browser tests include `/admin/assignments`, the manufacturer sign-in pages and the signed-in manufacturer screens (`npm run e2e:users` now also creates a test manufacturer account).

## 7. Open points

- The manufacturer portal is in English only (e-mails are NL or EN per manufacturer).
- Manufacturer accounts have no two-factor authentication yet; consider it before launch.
- Add the manufacturer module to the privacy statement and the processing register (manufacturers receive pseudonymous customer references and city).
