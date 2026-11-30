# 11 — Phase 3 Status: Product Catalogue, Documents & Inventory

Status date: 2026-11-30.

## 1. Delivered

### API

| Area | What works |
|---|---|
| Products | CRUD · per-language translations (name, slug, short and full description, key features, intended use, safety, warranty, SEO) · publication workflow per language · **verification gate**: products cannot be published until a Product Manager marks them verified (D6), and withdrawing verification takes them offline everywhere · duplicate (copy starts unverified, specs unverified) · soft delete and restore (blocked while physical units exist) · bulk actions (verify, publish/unpublish per language, availability, featured) |
| Field-level rights | Language-neutral fields (manufacturer, category, model, SKU, offer flags, availability) need `products.manage`. Translators can edit only the translations. |
| Specifications | Typed definitions with NL/EN labels. Values are stored per product with source document, verifier and date. **Only verified values are shown publicly**, and verifying a value requires a manufacturer source document. |
| Documents | Library of manuals, datasheets, certificates and brochures · per-language title · version history (only the current version is served) · expiry dates · public/private (private files only through signed URLs) · cannot be deleted while attached to a product |
| Inventory | Warehouses · serial-numbered units (unique per product) · conditions (available, reserved, rented, in maintenance, damaged, retired) · every condition or location change writes a stock movement in the same transaction · **public availability can be derived from units** (threshold for "limited stock") · never exposed publicly |
| CSV | Export (UTF-8 with BOM for Excel, formula-injection safe) · import matched on SKU with a **dry run** that shows the plan and row errors before anything is written. New rows start as draft and unverified, and live translations are never overwritten. |
| Public endpoints | Listing with faceted filters (category, manufacturer, availability, purchase/rental, search, verified spec filters), sorting and pagination · product detail with alternates · compare (max 4) · featured products · manuals · supported equipment · product URLs in the sitemap |
| Menus | "Product category" and "Catalogue / manuals" links. Shown only while there is live content behind them. |
| Cache | After every successful admin change the API asks the web app to drop its cached public data (shared secret, debounced), so changes appear on the next page load. |

### Website

- `/nl/producten` and `/en/products`: grid/list view, filters as a plain GET form (works without JavaScript, shareable URLs), mobile filter drawer, sorting, pagination, comparison selection with a floating bar.
- Category pages: `/nl/producten/c/{slug}`.
- Product page: gallery with keyboard thumbnails and a zoom dialog, availability (icon + text), purchase/rental/maintenance chips, quote, rental and maintenance request links (pre-filled e-mail), click-to-call, a medical note ("your doctor decides…"), verified specs table, downloads with size and language, related products, and Product + BreadcrumbList JSON-LD (no prices or ratings).
- Compare page: `/nl/producten/vergelijken?ids=…`, noindex.
- Manuals page: `/nl/handleidingen`.
- Page-builder sections: **Featured products** (hidden when nothing is live) and **Supported equipment**, added to the homepage and the maintenance page.
- A wrong language/segment pair (for example `/nl/products`) returns 404.

### Admin

Products (list, filters, bulk actions, CSV), product editor (general, content per language, images, documents with new versions, specifications with verification, related products, verification and publication panel), categories, manufacturers, specification types, document library, inventory (units, warehouses, movement history).

### Data

- 8 categories (NL/EN), 11 manufacturers, 10 specification types (no values).
- 19 catalogue products and 4 repair-only models from the reference site. **All are drafts that need verification.**
- **Imported from fermeditech.nl (authorised, D5):** 19 product photos and 18 manuals (53 MB). Each was content-sniffed, the images re-encoded with metadata stripped, and the source URL kept in `media.source_url`. Re-run with `npm run assets:import --workspace @fermeditech/api` (idempotent).

## 2. Verification

| Check | Result |
|---|---|
| API tests | 25/25 pass (14 from phase 2 + 11 catalogue), also on repeat runs. They cover: verification gate, translator restrictions, publish per language with no wrong-language serving, menu appears only with live products, withdrawal takes products offline, all listing filters, the supported list without links for repair-only models, verified-only specs and the source-document requirement, inventory-derived availability with stock movements and the duplicate-serial rejection, deletion blocked by active units, no inventory data in public responses, CSV formula escaping, and dry-run vs. real import. |
| Shared tests | 12/12 |
| Browser run (Playwright) | 20/20 steps. Through the admin UI: bulk verify, then publish NL and EN for 6 products. Then the public listing, category and manufacturer filter, list view, product page, zoom dialog, language switch staying on the same product, compare, manuals page with a working PDF download, supported equipment, header mega-menu and the wrong-segment 404. The only console message is a hydration warning caused by Playwright's own screenshot styling (`caret-color`), not by the app. |
| Clean-up | The demo products were un-verified again through the API (audit-logged) and the temporary QA admin account was deleted. The database is back to "all products draft + needs verification". |
| Type-check / build | API and web `tsc` clean · `next build` succeeds |

## 3. Issues found and fixed during verification

1. **CSV export route clash:** `GET /export.csv` was caught by `GET /:id`. Moved to `/export/csv`.
2. **15 MB file limit:** too small for manufacturer manuals (the Inogen G5 manual is 16.9 MB). PDFs are now allowed up to 50 MB; images stay at 15 MB.
3. **Stale public pages after publishing:** the first visitor saw cached data. Fixed with API-triggered on-demand revalidation.
4. **Empty layout:** products without long content showed a lonely document box. Documents now move under the summary in that case.
5. **Mobile:** the search button overflowed the screen. Fixed.
6. **Specification filter checkbox did nothing.** It now drives real filters (yes/no and maximum value, verified values only).
7. **Dev-server note:** Turbopack (dev mode only) did not pick up route folders created while it was running. A restart fixed it; production builds are not affected.

## 4. Known limitations

| Item | Plan |
|---|---|
| Quote, rental and maintenance buttons open a pre-filled e-mail. There are no online forms yet. | Request forms with CRM records in phase 5 |
| Availability derived from inventory ignores future reservations | Rental reservations in phase 5 |
| Product video embeds and accessories as separate products are not yet in the editor (relationships support "accessory" and "spare part") | Phase 5/6 as needed |
| No AVIF variants; WebP only | Phase 7 |
| Translation-completeness reporting for products appears in the list but not yet in the dashboard | Phase 6 |

## 5. Client action needed

Products go live only after a **Product Manager verifies** each one (Admin → Products → filter "Needs verification" → check the data against the manufacturer documentation → Mark verified → Publish NL/EN). The answers to Q7 (exact model names, categories, sale/rental per product) are needed first. See [09](09-decisions-and-open-questions.md).
