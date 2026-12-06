# 06 — UI/UX Design System

The target is a calm, premium European medical-technology look. It must be very legible for elderly and breathless users and identical in quality across the public site, the quotation page and the admin.

## 1. Colour tokens and measured contrast (WCAG 2.2)

> **Update 2026-11-30 (D20):** the brand palette now follows the Fermeditech logo. Current defaults: primary `#1E7395` (5.33:1 on white), logo blue `#2890BA` (accents/logo, 3.63:1, not for small text), navy `#0A2A3F`, logo red / accent `#D6323B` (4.8:1 both ways, also used as the danger/24/7 colour), light tint = 90 % white + logo blue. The table below documents the original proposal; the contrast rules and guard are unchanged and now also cover the accent colour.

| Token | Value | Use | Contrast (measured) |
|---|---|---|---|
| `--color-primary` | `#0756B5` | Buttons, links, active states | 6.98:1 on white. Passes AA for all text. |
| `--color-navy` | `#0A2540` | Header utility bar, footer, headings on light | 15.54:1 with white |
| `--color-tech` | `#009FD9` | **Decorative only:** icons, accent lines, illustration fills | 3.02:1 on white. **Fails for text.** Passes for large text and UI graphics (≥3:1). On navy: 5.15:1, allowed for text. |
| `--color-tech-text` | `#0077A8` | Derived token when the tech-blue hue is needed as text on white | 5.00:1 |
| `--color-light` | `#EAF4FF` | Tinted sections, selected rows, info alerts | primary on it 6.28:1 |
| `--color-bg` | `#F6F9FC` | Page background | |
| `--color-surface` | `#FFFFFF` | Cards, inputs | |
| `--color-text` | `#14243A` | Body text | 15.63:1 white / 14.80:1 bg |
| `--color-text-muted` | `#64748B` | Secondary text | 4.76:1 white · 4.50:1 bg (borderline). **Not allowed on `--color-light`** (4.28:1). |
| `--color-success` | `#16803D` | In stock, success states | 5.01:1 |
| `--color-warning` | `#D97706` | Limited stock (icon/border only) | 3.19:1, **fails for text** |
| `--color-warning-text` | `#B45309` | Warning text on white | 5.02:1 |
| `--color-danger` | `#DC2626` | Errors, 24/7 emergency button | 4.83:1 both directions |

**Fixed brand colours (D40).** The brand colours are no longer an admin setting: they are fixed in `DEFAULT_BRAND` and its unit tests run the checks below. The original admin-configurable design, for reference: Admins choose colours only for the *brand* tokens (primary, navy, tech). On save, the API computes the derived text tokens and checks every required pairing (button text on primary, link on white and bg, footer text on navy, …). It **rejects any palette with a text pairing below 4.5:1, or a UI pairing below 3:1**, and shows which pairing failed and a suggested darker value. Status colours are locked.

## 2. Typography

- **Font:** *Plus Jakarta Sans* for headings and *Inter* for body text. Self-hosted WOFF2 subsets (latin, latin-ext for Dutch diacritics), `font-display: swap`, preloaded. No Google Fonts request, so no third-party IP transfer under GDPR.
- **Fluid type scale** (rem, clamp): body **18 px** (1.125rem) on public pages for readability (16 px minimum in the admin) · line-height 1.6 for body, 1.2 for headings · paragraph max-width 68ch.
- **Scale:** display 3.5→2.25rem · h1 2.75→2rem · h2 2→1.625rem · h3 1.5→1.25rem · h4 1.25rem · small 0.9375rem. Text never goes below 14 px.
- Dutch text runs about 15–30 % longer than English. Buttons and nav items are sized for NL, with `hyphens: auto` and `lang` set on the content.

## 3. Spacing, shape, elevation

- **Spacing:** 4 px base: 4, 8, 12, 16, 24, 32, 48, 64, 96.
- **Radius:** 8 (inputs), 12 (cards), 999 (pills).
- **Shadows:** two levels only (`0 1px 2px rgb(10 37 64 / .06)`, `0 8px 24px rgb(10 37 64 / .08)`).
- **Touch targets:** at least **44×44 px** (WCAG 2.2 target size). Primary buttons are 48 px tall.
- **Focus:** 3 px `--color-primary` outline with 2 px offset, plus a white inner ring on dark backgrounds. Never removed.
- **Motion:** 150–250 ms ease-out on hover and opening only. `prefers-reduced-motion` disables all non-essential motion. No autoplaying carousels (the hero slides change only when the user acts, and a pause control is always visible).

## 4. Component inventory

| Component | Key rules |
|---|---|
| Button (primary / secondary / ghost / danger) | Text always visible (no icon-only without `aria-label`). Loading state keeps width. |
| Emergency call button | Danger colour, phone icon plus number as text, `tel:` link. Always visible in the header; sticky bottom bar on mobile. |
| Availability badge | Icon **and** text (never colour alone): ● In stock · ◐ Limited · ○ Out of stock · ↻ Rental only · ✉ On request · ⏳ Coming soon · ✕ Discontinued |
| Product card | Image (4:3, lazy, srcset AVIF/WebP), manufacturer, model, short description (2 lines), availability, sale/rental chips, *View product* and *Request information* |
| Service card | Photo, title, 2-line summary, single CTA |
| Info card, Alert (info/success/warning/danger) | `role="status"` for non-urgent, `role="alert"` for errors |
| Breadcrumbs | `nav[aria-label]` + `BreadcrumbList` JSON-LD |
| Header nav + mega menu | Disclosure pattern (button + `aria-expanded`). Esc closes. Arrow keys inside. Works without hover. |
| Dropdown, Tabs, Accordion | WAI-ARIA Authoring Practices patterns |
| Modal / Dialog | Native `<dialog>`, focus trap, return focus, Esc, labelled title |
| Tooltip | Supplementary info only, never the sole carrier of meaning. Shows on focus too. |
| Form field | Visible `<label>`, hint text, error text linked by `aria-describedby`, error summary at the top on submit, `autocomplete` attributes |
| Multi-step form (holiday) | Step indicator with "Step 2 of 5", saved progress, back without data loss, review step |
| Data table (admin) | Server pagination, sortable headers (`aria-sort`), column chooser, sticky header, bulk-select, empty and loading states |
| Skeleton loader, Empty state, Pagination | Skeleton respects reduced motion. Empty states offer a next action. |
| Gallery + zoom | Keyboard navigable thumbnails, zoom in a dialog, alt text per locale |
| Toast / notification | Polite live region, does not auto-dismiss errors |

## 5. Layout

- **Breakpoints:** 480 / 768 / 1024 / 1280 / 1536. Content max-width 1200 px, wide 1360 px.
- **Header:** utility bar (customer service phone, email, opening hours, NL/EN) → main bar (logo · mega-nav · search · *Request a service* · *24/7 Breakdown*) → optional announcement strip.
- **Mobile:** logo, call button and menu button. The full-screen menu has accordions. A sticky bottom bar holds *Call 24/7* and *Request service*.
- **Admin:** collapsible sidebar (the groups of spec §25.2), top bar with global search, notifications, admin UI language and user menu. Content uses a 12-column grid. Forms use language tabs with completion badges (NL 100 % · EN 60 %).

## 6. Imagery

Only the client's authorized product photographs and approved stock healthcare photography are used. There are **no AI-generated device images**, and product photos are never retouched in ways that change the device. The pipeline converts uploads to AVIF and WebP at 480, 960 and 1600 px, strips EXIF (including GPS), and renders `<img srcset sizes loading="lazy" decoding="async">` with width and height set to prevent layout shift.
