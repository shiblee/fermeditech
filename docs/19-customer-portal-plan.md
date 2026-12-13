# 19 — Customer portal: the old panel and how to bring it into the new site

Status: analysis and plan, 2026-12-13. Nothing built yet. Needs the decisions in §6 before step 1.

## 1. What the old panel is

The old "customer section" is **not** a WordPress feature. It is a folder of plain HTML pages on the old Strato
hosting: `/axioncontinu/` inside the www.fermeditech.nl WordPress folder (`STRATO-apps/wordpress_01`). It was built
from a purchased admin template ("Medifab – Bootstrap Admin Template") and filled in by hand for one customer:
**Axion Continu** (care organisation, region Utrecht). Title of the pages: "Fermeditech | Beheer systeem".

Reviewed on a Strato test copy at `https://oud.fermeditech-portaal.nl/axioncontinu/` (see §8).

| Fact | Consequence |
|---|---|
| Every page is static HTML. There is no database, no server code, no per-customer data. | Nothing can be "exported". The data has to be typed or scraped from the pages (§3). |
| The login page is a form with `action="#"` and unnamed fields. It does not check anything. | **There was never a working customer login.** Register, forgot password and chat link to pages that do not exist. |
| The pages are public: `https://www.fermeditech.nl/axioncontinu/dashboard.html` opens for anyone, without signing in. | The branch addresses, phone numbers, e-mail addresses and contact names of Axion Continu are public today. See §7, step 0. |
| The "work order" PDF is marked "Fictieve werkbon … uitsluitend bedoeld als voorbeeld". All repair rows have the same dates (20-05-2026 → 20-06-2026). | The repair data is **demo data**. Only the branch details look real. |

Separately, the old WordPress site has a page "Klantenportaal" (`/clients/`) with a Jetpack CRM client-portal
shortcode, and the other Strato install (fermeditech-portaal.nl) has an Elementor copy of the same pages. Neither
holds real customer data. They are earlier attempts at the same idea and are not part of the plan.

## 2. Complete functionality of the old panel, page by page

| Page (file) | What the customer sees | What actually works |
|---|---|---|
| **Login** (`login.html`) | Username, password, "Forgot your password?", "Register Now". | Nothing: the form submits to itself. Any input "works" because the pages are open anyway. |
| **Dashboard** (`index.html`, `dashboard.html`) | Header "Welcome Axioncontinu", customer logo. Four tiles "Number of repairs" per brand: Visionaire 15, Inogen 20, Invacare 46, Kröber 22. A table of repair jobs with columns **Branch, Pickup date, Delivery date, Number (of devices), Contact person, Invoice (Paid / Open), Details**, with "Show 10 entries", sorting and search (DataTables). | Sorting, search and paging work in the browser. Every "Details" icon opens the same page (`reparaties.html`). Tiles are fixed numbers. |
| **Company details** (`bedrijfgegevens.html`, title "Branches") | For each of the 12 branches: logo, name, address, postcode and city, contact person, phone, e-mail (mailto link), facility manager. | Display only. |
| **Repair job detail** (`reparaties.html`) | Header: branch, order number (#5487236), pickup and delivery date, contact person, phone, facility manager, e-mail. Tab **Repairs**: one card per device: photo, model, serial number, operating hours, work performed. Side panel **Download work order** (PDF) and **Download invoice**. Tab **Loan product(s)**: "no equipment was lent for this repair" + **Download loan terms**. | Tabs switch in the browser. Work order link opens one sample PDF in WordPress uploads. Invoice and loan-terms links go nowhere. |
| **Repairs overview** (sidebar menu, `reparatie-overzicht-bijnkershoek.html`) | Per branch: a table **Branch, Date, Product, Quantity, Serial number, Operating hours, Work order**. | Only the Bijnkershoek version exists. Product links (`krober.html`) do not exist. |
| **Contact us** (`contact-opnemen.html`, `contact-gegevens.html`) | Menu item. | Pages do not exist. |
| **Messages** (top bar) | Message list. | Template placeholder text (Lorem ipsum, fake names). |
| **Log out** | Menu item. | Goes back to `index.html`; nothing to log out of. |

So the functional idea, once real, is:

1. A care organisation signs in and sees **only its own** data.
2. It sees **all repair jobs** of its branches: when devices were picked up and delivered, how many, who the contact was, and whether the invoice is paid.
3. Per job it sees **each device** (model, serial number, operating hours, work performed), and can **download the work order and the invoice**.
4. It sees **loan equipment** supplied during a repair, with the loan terms.
5. It sees per branch the **repair history** of its devices, and **totals per brand**.
6. It sees and checks its **branch details** (address, contact person, facility manager).
7. It can **contact** Fermeditech.

## 3. Data found (everything that could be imported)

| Data | Amount | Real or demo |
|---|---|---|
| Customer organisation | 1 (Axion Continu, with logo) | Real |
| Branches (name, address, postcode, city, phone, e-mail, contact person, facility manager) | 12: Bijnkershoek, De Componist, De Drie Ringen, De Gildenborgh, De Parkgraaf, Domstate, IJsselwaerde, De Ingelanden, De Schutse, Huis aan de Vecht, Marienstein, Hospice Dementer | Looks real; client to confirm |
| Repair jobs (branch, pickup, delivery, quantity, contact, invoice status) | 12 rows | Demo (all the same dates) |
| Job detail with devices | 1 job (#5487236, Huis aan de Vecht, 3 devices) | Demo |
| Branch repair history lines | 5 lines (Bijnkershoek) | Demo |
| Work order PDF | 1 | Explicitly fictitious |
| Brand totals | 4 numbers | Demo; in the new site they are calculated |

Recommendation: import the **organisation, its logo and the 12 branches** (after the client confirms them). Do not
import the demo repair jobs into production; load them on a test server only, to show the client the new portal
with familiar content.

## 4. What the new site already has to build on

| Old panel needs | Already in the new site (apps/backend) |
|---|---|
| Separate sign-in area for an outside party | The manufacturer area (`/manufacturer`, D50/D51): `users.type`, `users.manufacturer_id`, sign-in, password reset, MFA option, lock-out, audit log. A customer area follows the same pattern. |
| Repair jobs with status, work performed, costs | `service_requests` (reference, status, serial number, model, work_performed, costs, dates) and `service_status_history`. |
| Work order PDF | `service_reports` (a file per service request). |
| Devices with serial numbers | `inventory_units` (our own stock) and free-text serial/model on service requests. |
| Loan equipment | `unit_assignments` (a unit handed out, expected return, return condition). |
| Private file downloads | Media storage with private files streamed after a signed-link check (7b). |

Missing: customer organisations and branches, customer users, the link from a service request to an organisation
and branch, several devices per job, pickup/delivery dates, invoice status and invoice file, loan terms document.

## 5. How the integration works, step by step

### Step 0 — Close the public old pages (before anything else)
Remove or password-protect the `/axioncontinu/` folder on the **live** old Strato site, so the branch and contact
details are no longer public. Needs the client's go-ahead; it does not affect the new website.

### Step 1 — Data model (database)
New tables, added as a migration next to the existing schema:

- `customer_organizations` — name, logo (media), active, notes.
- `customer_locations` (branches) — organisation, name, address, postcode, city, phone, e-mail, contact person, facility manager, active.
- `users` — new type `CUSTOMER` with `customer_organization_id` (like `manufacturer_id`). Optional: limit a user to some branches (`customer_user_locations`).
- `service_requests` — add `customer_organization_id`, `customer_location_id`, `order_number`, `pickup_date`, `delivery_date`, `invoice_status` (open/paid), `invoice_media_id`.
- `service_request_items` — one row per device in a job: brand/model (or product link), serial number, operating hours, work performed, photo.
- `service_request_loans` — loan equipment per job, linked to `unit_assignments` where it is one of our units.
- A "Loan terms" document in the existing documents module.

### Step 2 — Admin (Fermeditech staff)
- Admin → **Customers**: organisations, their branches and their portal users (invite, deactivate, reset password).
- Service request form: choose organisation and branch; add device lines; pickup and delivery date; invoice status; upload work order and invoice; add loan equipment.
- All existing service workflow (statuses, technicians, quality check) stays as it is.

### Step 3 — Customer area (front end)
At `/nl/klant` and `/en/customer`, with the website header and footer, the same way as the manufacturer area:

1. **Sign in**, forgot password, set password from an invitation e-mail. No self-registration: Fermeditech invites users.
2. **Dashboard**: tiles "repairs per brand" (calculated), table of repair jobs (branch, pickup, delivery, number of devices, contact, invoice status, details), with search, sorting, filter per branch and period.
3. **Repair job detail**: header with branch and order data; tab Repairs (device cards); tab Loan equipment (with loan terms); downloads for work order and invoice (private files, only for this organisation).
4. **Repairs per branch**: history table per branch (date, product, quantity, serial number, operating hours, work order).
5. **Branches**: the organisation's branch details, read-only (changes go through Fermeditech).
6. **Contact**: a form that creates an inquiry linked to the organisation, using the existing contact flow.
7. **Sign out.**

Every query is filtered on the signed-in user's organisation (and branches, if limited); tests prove one
customer can never open another's job, file or branch.

### Step 4 — E-mails
Invitation e-mail; optional "your repair is ready / delivered" and "new invoice available" e-mails, editable
under Admin → E-mail templates (NL and EN).

### Step 5 — Import
1. Create Axion Continu with its logo.
2. Import the 12 branches from a CSV the client checks first.
3. Create portal users for the people the client names.
4. Demo repair jobs only on a test server.

### Step 6 — Privacy and security
- Data processing agreement with each care organisation (their staff names and contact details are personal data).
- Per-organisation isolation tests, private file downloads, audit log of sign-ins and downloads, MFA available.
- Retention policy for repair jobs and documents.

### Step 7 — Test, review, go live
Feature tests and browser tests for the customer area; review on staging with the client; upload to the live
server as before; then remove the old `/axioncontinu/` pages and the Strato test environment (§8).

## 6. Decisions needed from the client

1. Customer accounts were removed on purpose (D48). This brings back **accounts for business customers only** (care organisations), not for private customers. Agreed?
2. Who gets a login: one per organisation, or per branch / facility manager? Should a user see all branches or only their own?
3. Is the invoice status kept in the website, or does it come from the accounting system? Same for the invoice PDF.
4. Are the 12 branch details correct and may they be imported?
5. Which e-mails should customers receive?
6. Should customers be able to report a new repair from the portal (a service request pre-filled with their branch)? The old panel did not have this; the new site has the request form already.
7. May the old public `/axioncontinu/` pages be removed now (step 0)?

## 7. Rough size

| Step | Size |
|---|---|
| 1 Data model | small |
| 2 Admin screens | medium |
| 3 Customer area (7 pages) | medium–large |
| 4 E-mails | small |
| 5 Import | small |
| 6 Privacy/security tests | small–medium |
| 7 Test and go live | small |

## 8. Review environment (to remove afterwards)

- Strato test environment of www.fermeditech.nl: `STRATO-apps/wordpress_01/clone`, with `WP_HOME`/`WP_SITEURL` set to the subdomain in its `wp-config.php`.
- Subdomain `oud.fermeditech-portaal.nl` (internal forward to that folder), created 2026-12-13.
- Neither touches fermeditech.com, fermeditech.nl, DNS or e-mail. Delete both once the review is done.
- Local copy of fermeditech-portaal.nl (the Elementor mockup) on the developer Mac; not needed for this plan.
