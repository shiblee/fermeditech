# 14 — Phase 6 status: content, insights, privacy

Status date: 2026-12-03.

## 1. What is built

| Area (spec) | Delivered |
|---|---|
| Knowledge centre §22 | Articles in NL/EN that publish independently: categories, tags, featured image, sources, SEO and scheduling. Medical articles can only be published after a Medical Content Reviewer approves the latest content. Edits make the review stale, and live medical content cannot change without a new review. Public pages are `/nl/kennisbank` and `/en/knowledge`, with search, categories, paging, reading time, a review badge, sources, related articles, hreflang and Article/MedicalWebPage JSON-LD. Articles appear in the sitemap and footer once live (feature `blog`). |
| Redirects §27, §38 | Changing the address of a live page, article or product creates a 301 automatically. Chains are collapsed and loops removed, so every redirect is one hop, and a live address is never shadowed. The admin manager covers manual (301/302, external https) redirects, CSV import for the migration, hit counts, and filters. The web proxy applies redirects from a cached map. |
| E-mail templates §24 | Per-language editor for subject and text with allowed placeholders only, a live preview in the branded layout, a test e-mail to yourself, and restore-to-default. Template text is now HTML-escaped as well as the variables. |
| E-mail address change §18 | From the portal profile, with the password required. The change is confirmed from the new address and the old address is warned. The CRM record follows, sessions end, and addresses already in use are not disclosed. |
| Consent and analytics §28, §32 | Cookie banner (only when analytics is on) with equal-weight accept and decline; changeable via "Cookie settings" in the footer. Analytics is first-party with no cookies or IP addresses: a daily keyed hash identifies a visitor, query strings and e-mail addresses are stripped, and DNT/GPC and bots are ignored. It counts page views, downloads, phone clicks, sent forms and search terms. |
| Reports §28 | Website report: visitors per day (accessible chart with tooltips and a table view), top pages, referrers, devices, languages, searches and conversions, with change against the previous period. Operations report: inquiries, median service response and resolution times, quotation acceptance and value, rental utilisation, holiday, training and device registrations, with a monthly CSV export. |
| Privacy requests §32 | Public form (page block on the privacy page) for all six rights. Identity is confirmed by e-mail, with the same response for unknown addresses and the statutory one-month due date. In the portal, customers can download their own data instantly or request erasure. The admin queue shows overdue flags, data export, and erasure by anonymisation. Records the law requires to be kept (quotations, device service history) are retained without identifying the person. The outcome is e-mailed together with the right to complain to the AP. |
| Staged edits §20 | Editing a live page stores a draft next to the live content. A publisher publishes it (new version, redirect on address change) or anyone discards it; taking the page offline merges the draft. Medical/legal pages need approval after the draft's last change. Editors can now work on live pages. |
| Scheduled publication | A job runs every minute: due pages, articles and products are published, and the web cache is refreshed, also when section or announcement show/hide times pass. |
| AI translation drafts §19.6, §29 | Optional and off by default; needs `aiAssistance` and `ANTHROPIC_API_KEY`. "Draft with AI" in the page and article editors uses Claude Opus 5.5 with structured output, with the server-side refusal fallback enabled. Only human-readable strings are sent; links, images and settings are never sent. The result is always a marked draft, a live page gets a staged draft, a live article is refused, and existing text is only replaced after confirmation. |

## 2. Verification

- 21 new integration tests across `blog`, `redirects`, `email`, `analytics`, `privacy`, `page-drafts` and `ai`, plus 2 earlier tests updated for staged edits: 111 API tests in total, all passing.
- AI tests use a stand-in translator, so no paid API calls are made in tests.
- Manual checks on the development servers:
  - A live redirect returned 301 and its hit was counted.
  - The consent banner and the footer "Cookie settings" link render.
  - All new admin, portal and public pages load.

## 3. Not done in this phase

| Item | Status / plan |
|---|---|
| Admin interface in Dutch | Not started. It needs a translation layer across about 60 admin screens; a half-translated admin would be worse than a consistent English one. Planned as its own step. |
| Technician mobile view and route planning | Technicians use the responsive admin for now. |
| Staff preview of a staged page draft on the public layout | Editors see the draft in the editor only. |
| Charts were checked by build and type check, not visually in a browser | Check the reports page in a browser before handing over. |
