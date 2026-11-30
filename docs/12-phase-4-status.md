# 12 — Phase 4 status: customer portal, devices and e-mail

Status date: 2026-11-30.

## 1. What is built

| Area | Delivered |
|---|---|
| Customer accounts | Registration (feature flag `customerRegistration`), e-mail verification, password reset (customers and staff), organisation invitations. One-time tokens are stored as hashes. Responses never reveal whether an address has an account. Verifying links the account to the existing CRM customer with the same e-mail. |
| Customer portal (`/portal`, NL/EN) | Overview (device counts, upcoming maintenance and warranty dates, 24/7 contact), devices (list, register, correct, detail with history, schedule, QR code and printable label), organisation (users, roles, locations, departments), notifications, profile (details, address, language, marketing consent, password). |
| Device registration (§17) | Workflow SUBMITTED → VERIFICATION_PENDING → APPROVED, with CORRECTION_REQUESTED and REJECTED. Notes on these decisions are sent to the customer. Duplicate serials per manufacturer are rejected regardless of spaces, dashes or case. Each device gets a reference (`DEV-2026-000001`). Approval activates the device, issues the QR code and starts reminders. |
| Device lifecycle | Use status (active, unavailable, retired, archived) via a shared workflow; maintenance status (due, under maintenance, under repair, OK). Recording completed maintenance plans the next date from the interval. Ownership transfer keeps a history and notifies the new owner. |
| QR codes (§17.5) | Random token per device; public page `/d/<token>` shows model, the last 4 characters of the serial, maintenance status and the 24/7 number. It never shows owner, location or contact data. 62 × 40 mm label printing from admin and portal. The code can be regenerated. |
| Reminders (§17.6) | Hourly job: devices due within 14 days are flagged; maintenance/inspection reminders 30, 7 and 0 days before, warranty 60 and 14 days before. Each stage is sent once (`reminder_dispatches`). E-mail plus in-portal notification. |
| E-mail (§24, brought forward) | Queue in `email_logs` with retries (exponential back-off, 5 attempts), idempotency keys, NL/EN templates with branded HTML. Template data is deleted after delivery or final failure; bodies are never stored. SMTP via `SMTP_URL`. Without it (development), mails are saved as `.eml` files in `apps/api/storage/mail-outbox` and links are printed in the API log. Admin → E-mail log. |
| Admin | Customer devices (registration queue oldest-first, filters, detail, edit, decisions, maintenance, transfer, QR label), Customers (search, detail, internal notes, portal invitation), Organizations (create, users, locations, departments), E-mail log, dashboard tiles and alerts, "Forgot your password?" for staff. |

## 2. Access rules

- Portal data is scoped to the customer's own personal devices plus the devices of organisations they belong to. Anything else answers 404.
- Organisation administrators manage users, locations and departments. Staff members can only view, and do not see colleagues' e-mail addresses. An organisation always keeps at least one administrator. A member who leaves loses access immediately.
- Staff accounts cannot use the portal and customer accounts cannot use the admin.
- Staff names are not shown to customers: history entries show "Fermeditech".

## 3. Verification

- 16 new integration tests (`apps/api/test/portal.test.ts`) cover all the access rules above, the full registration workflow, duplicate serials, the QR page leaking no personal data, reminder deduplication, maintenance planning, ownership transfer, invitations and password reset. Total: 47 API tests and 13 shared tests, all passing.
- Manual run against the development servers: register → verification link → sign in → register a device.

## 4. Known limitations

| Item | Plan |
|---|---|
| Customers cannot upload a photo of the type plate or the invoice yet | Phase 5, together with request attachments |
| "Report a breakdown" on a device calls the 24/7 number; online service requests linked to the device come with the service module | Phase 5 |
| Technician assignment on a device works, but technicians are not yet managed in the admin | Phase 5 |
| Jobs run inside the API process, using a PostgreSQL advisory lock so only one instance runs each job; there is no Redis | Revisit if load requires it (D22) |
| Changing the e-mail address of an account goes through customer service | Phase 6 (re-verification flow) |
| Admin e-mail template editor | Phase 6 (templates are already read from the database first) |
