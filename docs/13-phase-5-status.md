# 13 — Phase 5 status: service, sales, rental, holiday oxygen and training

Status date: 2026-12-01.

## 1. What is built

| Area (spec) | Delivered |
|---|---|
| Service requests §10 | Maintenance, repair, installation and inspection requests from the website form (page block on the maintenance page), the portal (with a registered device) or staff (phone). Queue ordered urgent first, then oldest. Technicians, appointments (customer notified), a work report (checklist, parts, costs), notes the customer can see, and a quality check (completion needs `approve`). Linked devices follow the job: under maintenance/repair, then maintenance completed with the next date planned. |
| 24/7 breakdowns §11 | Their own workflow (assessed → dispatched → on site → resolved). Replacement units are reserved without overlap and released on closing. The form shows the 24/7 number prominently. Open breakdowns are flagged on the dashboard. |
| Technicians | Linked to staff accounts with region and skills. Technicians without planning rights only see the jobs assigned to them. |
| Quotations §12 | Lines with unit, discount and per-line VAT (rates set in Settings → Quotations). Totals are integer cents with shared arithmetic. Draft → approval (`quotations.approve`) → sent. Sending freezes a branded NL/EN PDF and e-mails a portal link, or a personal `/q/<token>` link for customers without an account. The customer accepts (explicit agreement plus name) or declines; only the first answer counts and the author is e-mailed. A revision creates a new version and retires the old link. An hourly job marks quotations expired. Linked service, rental and holiday requests move along with the quotation. |
| Rentals §12 | A rental form with a live yes/no availability check on product pages (feature `rentalInquiries`), plus portal and staff bookings. Units are allocated and confirmation reserves them: a database exclusion constraint blocks double bookings, including simultaneous ones. Hand-over, extension (re-checked for overlap), return (unit out of circulation), then inspection (back in stock or damaged). Planning board of units × days. |
| Holiday oxygen §13 | Five-step request (page block, feature `holidayDelivery`) with destination coverage and lead-time hints. Explicit consent for health data (art. 9(2)(a)) and a retention date. Destinations are managed in the admin. Uncovered destinations can only be confirmed with a recorded arrangement. Equipment is reserved for the trip plus delivery and collection buffers; delivery and collection are planned. |
| Fit to Fly / travel documents §14 | Medical equipment declaration and equipment ID (NL/EN PDF) generated from the reserved units' verified product and serial data. Customers download them in the portal once equipment is reserved. Health documents are not uploaded (open question Q10). |
| Training §15 | Courses (NL/EN), trainers and sessions. A catalogue block with open dates and seats left. Bookings for several participants are confirmed while seats last, otherwise waitlisted (a per-session lock prevents overbooking). On-site requests. Attendance and pass per participant. Certificates are issued only after attendance, a pass and approval: numbered PDF, public verification page `/c/<token>`, revocation. |
| Consultation §16 | An inquiry form of type CONSULTATION on the advice page (seeded; the page is published once the client supplies copy, Q1). |
| CRM conversion §23 | An inquiry converts into a linked service request or a draft quotation and is marked converted. |
| Website | The product page "quote", "maintenance" and "more information" buttons open pre-filled site forms instead of e-mail; rental opens the inline rental form. |

## 2. Verification

- 39 new integration tests across `services`, `quotations`, `rentals`, `holiday`, `training` and `crm` (87 API tests in total) plus a shared arithmetic test (14 shared). All pass.
- They cover, among other things: double-booking blocked under concurrency (rentals and training), technician scoping, approval rights, frozen quotation PDFs, no internal notes or staff names in customer views, uncovered-destination rules, consent requirements, and certificate verification and revocation.
- Manual checks against the development servers: all new pages load, the forms render on their CMS pages, a public service request creates SRV-2026-000001 and sends the e-mail, and the quotation PDF layout was checked visually.

## 3. Decisions

See D25–D29 in [09](09-decisions-and-open-questions.md).

## 4. Known limitations

| Item | Plan |
|---|---|
| Customers cannot attach photos or files to service or rental requests | With S3 storage and malware scanning (phase 7) |
| Approval of quotations does not enforce four eyes (an approver may approve their own draft) | Configurable rule once the client confirms the approval policy |
| No online payment; acceptance creates no invoice | Optional payment module (off by default, D3); invoicing stays in the accounting system |
| Technician route planning and a technician mobile view | Phase 6 |
| Rental rates are entered per quotation; no price list per product | Once the client supplies rental rates |
| Training content, holiday destinations, VAT treatment and quotation validity are placeholders | Open questions Q6, Q8, Q9; D4 |
