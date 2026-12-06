# 17 — Unit assignments and sign-up e-mails

> **Update 2026-12-06 (D50):** manufacturers are our partners again in a new form: each has a logo for the website's partner logo strip and can have a sign-in account for the manufacturer area at /manufacturer. Since D51 the unit tools live under each product (Admin → Products → Units, assignments & history), and the manufacturer area shows the manufacturer's own units, their status, city, dates and history (no personal data).

Status: built, tested. Not yet committed.

The manufacturer portal (`/manufacturer`), manufacturer accounts, and the activity and weekly e-mails to manufacturers were removed on 2026-12-06 at the client's request (D37). Unit assignments are now an admin-only tool.

## 1. Sign-up e-mails

A new customer gets two e-mails:

1. **Confirm your e-mail address** (`auth.verify_email`, link valid 48 hours). Sent on registration and from "Send again".
2. **Welcome — your account is active** (`auth.welcome`). Sent once, right after the address is confirmed (also when the address is confirmed through a password reset). Idempotency key `auth.welcome:<userId>`, so it is never sent twice.

Both texts are editable under Admin → E-mail templates (NL and EN).

**Why no e-mail arrived in development:** without `SMTP_URL`, e-mails are not sent but saved as `.eml` files in `apps/api/storage/mail-outbox`. Admin → E-mail logs shows every e-mail and its status. To send real e-mail while testing, set `SMTP_URL` and `MAIL_FROM` in `apps/api/.env` (see `.env.example` for the Gmail format) and restart the API. Never commit the password.

## 2. What the admin can do

- Assign an available unit (by serial number) to one customer, set or change the expected return date, register the return with its condition.
- Add a note to a unit's timeline.
- See assignments, the complete history of every unit and product, warning signs, AI analysis and questions.

Where to find it in the admin panel:

- **Products → Assignments & history**: overview, overdue returns, units with warning signs, latest activity, "Ask about your equipment".
- **Product list → "Units, assignments & history"**: every unit of the product, with an Assign / Return button per unit.
- **Inventory → "Assign / history"** per unit.
- **Unit page**: assign, register return, change return date, add note, statistics, warning signs, AI analysis, assignments table, timeline, stock movements.

Manufacturers themselves only have a name and an Active/Inactive status (Admin → Manufacturers). Inactive manufacturers are left out of the website's manufacturer filter and out of the manufacturer choice for new products.

## 3. Rules

- One open assignment per unit (database: partial unique index `unit_assignments_one_open`). A second assignment gets 409.
- Only `AVAILABLE` units can be assigned, and not while a rental/holiday reservation that has not ended is on the unit.
- While assigned, the unit's condition is `ASSIGNED`; it cannot be changed by hand (register the return instead), and `ASSIGNED` cannot be set by hand.
- Return condition: available, needs maintenance, or damaged.
- Every change is a **unit event** (`unit_events`) on the unit's timeline: received into stock, assigned, returned, status changed (including rental out/return/inspection), moved between warehouses, note, expected return date changed. Nobody is e-mailed.

## 4. Privacy

- A customer gets a pseudonymous **reference** (`CUS-2026-000042`) on first assignment.
- Event data holds no names or addresses. The AI receives an assignment only as its reference and city, never the name or contact details (tests check the prompts). Since D48 the person a unit goes to is typed in on the assignment (name, optional e-mail, phone and city); there are no customer records.

## 5. AI ("artificial intelligence")

Off unless **Settings → Features → AI assistance** is on and `ANTHROPIC_API_KEY` is set (model `claude-opus-5-5`, structured JSON output). Without it, everything works; the AI parts are simply hidden.

| Feature | Where |
|---|---|
| History summary with risks and suggested next steps | Unit page, product page |
| Plain-language questions ("Which units came back damaged this year?") | All units, or one product |

Warning signs are **calculated, not guessed** (the AI explains them): returned 3+ times in 180 days, 2+ assignments ending within 14 days, 2+ returns needing maintenance or damaged in a year, overdue return, available but unused for 90+ days.

AI requests are limited to 10 per minute per user.

## 6. Technical notes

- Tables: `unit_assignments`, `unit_events`, contact columns on `unit_assignments` (D48). Migrations `20261205090000_phase8_manufacturer_assignments`, `20261205090100_phase8_assignment_constraints`; the portal was removed in `20261206180000_remove_manufacturer_portal` (drops manufacturer accounts, account type `MANUFACTURER`, `users.manufacturer_id`, the manufacturer e-mail settings, `unit_events.manufacturer_id / notified_at` and the three manufacturer e-mail templates; adds `manufacturers.is_active`).
- API: `/api/admin/assignments/*`.
- Code: `apps/api/src/modules/units/` (service and routes), `apps/api/src/modules/ai/client.ts` (shared AI helper with a test stub), web `app/admin/(panel)/assignments/`, `components/units/UnitViews.tsx`.
- Tests: `apps/api/test/units.test.ts` (also checks that the portal, account and notification endpoints are gone).
