# 05 — Multilingual Architecture & Sitemap

> **Update 2026-12-06 (D52):** the Knowledge centre, announcements, redirects, quotations and rentals (with equipment reservations and holiday travel documents) were removed completely, and Reports moved into the Dashboard. Parts of this document that describe those features are kept for history only.

> **Update 2026-12-06 (D48):** there are no customer accounts any more. The customer portal, customer devices (with QR pages and reminders), organizations, notifications and the login history were removed, with their tables. Each request stores the sender's name, e-mail and phone itself. Parts of this document that describe those features are kept for history only.

## 1. Languages

| Code | Locale | Name | Default | Enabled |
|---|---|---|---|---|
| `nl` | nl-NL | Nederlands | ✔ (configurable) | ✔ |
| `en` | en | English | | ✔ |

Adding a language is a DB row plus translations. No code change and no redesign. `languages.url_segments` stores that language's localized route words.

## 2. Three layers of translatable content

| Layer | Storage | Examples |
|---|---|---|
| **Entity content** | `*_translations` tables, one row per locale | Pages, sections, products, categories, menus, FAQs, blog, training, email templates, settings with text |
| **UI strings** | `translation_strings (namespace, key, locale)` | Buttons, form labels, placeholders, validation messages, portal copy, cookie banner |
| **Fallback bundle** | `apps/web/src/i18n/fallback.{nl,en}.json` in code | Only system errors shown before the DB is reachable (for example "Service unavailable") |

No business copy is hard-coded in components (§42).

## 3. Independence and fallback rules

1. Each translation row has its own `status`, `translation_status`, `publish_at`, `updated_by`, versions and review fields. Saving or publishing NL never writes EN rows, and the reverse. Covered by a test.
2. **Public fallback** for a missing or unpublished translation:
   - **Product, category, blog, training:** the item is **not listed** in that language and its URL returns 404. It is never shown in the wrong language.
   - **Legal, medical, safety or regulatory pages** (template `legal`, or `requires_medical_review`): never fall back. They return 404 with a link to the available language version, labelled clearly ("Deze pagina is alleen beschikbaar in het Engels").
   - **UI strings:** fall back to the default language, and the key is logged in *Missing translations*.
3. The admin shows a completion % per entity: filled translatable fields ÷ required translatable fields, per locale.
4. **Optional AI translation drafts** (§19.6) create a translation with `translation_status = DRAFT` and `source = AI`. Publishing requires a human `approve`. Medical, legal and safety content additionally requires a Medical Reviewer. Disabled unless `features.ai` is on and a provider key is configured.

## 4. Routing

- Every public URL starts with the locale: `/nl/...`, `/en/...`.
- `/` → 302 to the visitor's saved preference (cookie `ft_lang`), else `Accept-Language`, else the default language.
- **Static route segments** come from `languages.url_segments`, for example `products ↔ producten`.
- **CMS page slugs** come from `page_translations.slug`.
- **Language switcher:** the server resolves the *same entity* in the target locale (`pageId`/`productId` → target slug) and keeps the query string (filters, search, page). If no published target exists, it links to the target-language home with a notice.
- **SEO:** `<html lang>` per locale. `<link rel="alternate" hreflang>` only for translations that are actually published, plus `x-default`. Self-referencing canonical. Per-locale XML sitemap and a sitemap index.

## 5. Sitemap

| Area | NL | EN | Source |
|---|---|---|---|
| Home | `/nl` | `/en` | CMS page `home` (section builder) |
| About us | `/nl/over-ons` | `/en/about-us` | CMS |
| Vision & mission | `/nl/over-ons/visie-en-missie` | `/en/about-us/vision-and-mission` | CMS |
| **Products** | `/nl/producten` | `/en/products` | Catalogue (filters in query string) |
| Product category | `/nl/producten/c/{category-slug}` | `/en/products/c/{category-slug}` | Category translations |
| For rental / purchase | `/nl/producten?available=rental` / `?available=purchase` | `/en/products?available=rental` / `?available=purchase` | Catalogue filter (same parameter names in both languages, so filtered URLs survive the language switch) |
| Product detail | `/nl/producten/{product-slug}` | `/en/products/{product-slug}` | Product translations |
| Compare | `/nl/producten/vergelijken?ids=…` | `/en/products/compare?ids=…` | Catalogue |
| Supported equipment (repair) | `/nl/diensten/onderhoud-en-reparatie/ondersteunde-apparatuur` | `/en/services/maintenance-and-repair/supported-equipment` | Products with `is_catalogue_listed = false` or `maintenance_enabled` |
| **Services** overview | `/nl/diensten` | `/en/services` | CMS |
| Maintenance & repair | `/nl/diensten/onderhoud-en-reparatie` | `/en/services/maintenance-and-repair` | CMS + service request form |
| 24/7 breakdown service | `/nl/diensten/storingsdienst` | `/en/services/breakdown-service` | CMS + breakdown form |
| Sales & rental | `/nl/diensten/verkoop-en-verhuur` | `/en/services/sales-and-rental` | CMS + quote/rental forms |
| Training | `/nl/diensten/trainingen` | `/en/services/training` | CMS + training catalogue |
| Training course | `/nl/diensten/trainingen/{slug}` | `/en/services/training/{slug}` | Training translations |
| Customized advice | `/nl/diensten/advies-op-maat` | `/en/services/customized-advice` | CMS + consultation form |
| **Holiday oxygen** | `/nl/vakantielevering` | `/en/holiday-oxygen` | CMS |
| Holiday request (5 steps) | `/nl/vakantielevering/aanvragen` | `/en/holiday-oxygen/request` | Form |
| Fit to Fly | `/nl/fit-to-fly` | `/en/fit-to-fly` | CMS (medical review) |
| Customs declarations | `/nl/douaneverklaring` | `/en/customs-declaration` | CMS + documents |
| **Resources** | `/nl/hulpmiddelen` | `/en/resources` | CMS |
| Product manuals | `/nl/handleidingen` | `/en/manuals` | Documents (type MANUAL) |
| FAQ | `/nl/veelgestelde-vragen` | `/en/faq` | FAQs |
| Certificates | `/nl/certificaten` | `/en/certificates` | CMS + documents (CERTIFICATE) |
| MDR | `/nl/mdr-regelgeving` | `/en/medical-device-regulation` | CMS (regulatory review) |
| Customer support | `/nl/ondersteuning` | `/en/support` | CMS |
| Sports & wellness | `/nl/sport-en-welzijn` | `/en/sports-and-wellness` | CMS |
| News & articles | `/nl/nieuws`, `/nl/nieuws/{slug}` | `/en/news`, `/en/news/{slug}` | Blog |
| **Device registration** | `/nl/registratiesysteem` | `/en/device-registration` | CMS + form (account required) |
| Public device (QR) | `/nl/apparaat/{qrToken}` | `/en/device/{qrToken}` | Non-sensitive device info only |
| **Contact** | `/nl/contact` | `/en/contact` | CMS + contact form |
| Search | `/nl/zoeken?q=` | `/en/search?q=` | Products, pages, articles, manuals |
| Legal | `/nl/algemene-voorwaarden`, `/nl/privacybeleid`, `/nl/cookiebeleid`, `/nl/huurvoorwaarden`, `/nl/toegankelijkheid` | `/en/terms-and-conditions`, `/en/privacy-policy`, `/en/cookie-policy`, `/en/rental-terms`, `/en/accessibility` | CMS (legal template, no fallback) |
| Privacy request | `/nl/privacyverzoek` | `/en/privacy-request` | Form |
| **Customer portal** (noindex) | `/nl/klantenportaal/...` | `/en/customer-portal/...` | Portal |
| **Admin** (noindex, no locale) | `/admin/...` | | Admin, with its own UI language setting |

Old-site URLs are mapped to these routes in `redirects` (see 01-reference-audit §2).
