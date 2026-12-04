# 16 — Accessibility statement (draft)

**Status: draft for the client. Do not publish yet.** Before publishing:
- finish the manual checks in §4;
- fill in the contact details and dates marked `[…]`;
- have the client translate the statement into Dutch, then publish it at `/nl/toegankelijkheid` and `/en/accessibility`.

---

## Accessibility statement for fermeditech.nl

Fermeditech B.V. wants everyone to be able to use its website, including people with a disability. This statement covers www.fermeditech.nl: the public website in Dutch and English and the customer portal.

### Standard

We aim to meet the **Web Content Accessibility Guidelines (WCAG) 2.2, level AA**. This is the standard the European Accessibility Act (EAA) and the European standard EN 301 549 point to.

### How accessible the website is

The website **partly meets** WCAG 2.2 AA (`[update to "fully meets" when §4 is complete]`). That is because the manual tests with screen readers are not finished yet. Automatic tests found no problems that block use.

What we have done:

- **Testing:** every public page, in both languages, is tested automatically with axe-core against WCAG 2.2 AA, on a computer screen and on a phone screen. The sign-in screens and the customer portal are tested the same way. Every new version of the website must pass these tests before it goes live.
- **Colour contrast:** text meets at least 4.5:1. Brand colours set by the website administrators are checked for this automatically.
- **Keyboard:** the whole website works with a keyboard. The first stop is a "skip to content" link, and focus is always visible.
- **Structure:** every page has one main heading, a logical heading order, landmarks (header, navigation, main content, footer) and the correct language setting.
- **Images:** images have a text alternative; decorative images are skipped by screen readers.
- **Forms:** every field has a visible label. Errors are announced to screen readers and explain how to fix them.
- **Charts and tables:** charts can be read by keyboard and screen reader, and each chart can be shown as a table.
- **Motion and layout:** the page does not shift while it loads, and nothing scrolls sideways on a phone.

### Known limitations

| Limitation | What you can do instead | Planned fix |
|---|---|---|
| Product manuals are manufacturer PDF files. Some of these PDFs may not be accessible. | Ask us for the information by phone or e-mail; we will help you. | We will ask manufacturers for accessible versions. |
| The map on the contact page is an embedded OpenStreetMap map. | The address is given as text next to the map. | — |
| `[add any problems found in the manual checks in §4]` | | |

### Contact

If something on this website does not work for you, please tell us. We will reply within `[5]` working days.

- E-mail: `[info@fermeditech.nl]`
- Phone: `[036 230 28 66]` (working days, `[9:00–17:00]`)

### About this statement

This statement was drafted on `[date]` and last reviewed on `[date]`. It is based on automated tests (axe-core 4.14 with Playwright, and Lighthouse) and on the manual checks listed in §4.

---

## 4. Checks still needed before publishing (internal)

| Check | Who | Status |
|---|---|---|
| Screen-reader pass with NVDA + Firefox (Windows): homepage, catalogue with filters, a product page, contact form, holiday request (5 steps), portal sign-in and device registration | Tester | ⏳ |
| Same pass with VoiceOver + Safari (macOS and iOS) | Tester | ⏳ |
| Zoom to 200% and 400%: text stays readable and nothing is cut off (WCAG 1.4.4, 1.4.10) | Tester | ⏳ |
| Forms in error states: all multi-step forms (holiday, service, rental) | Tester | ⏳ |
| Accessibility check of the manual PDFs | Fermeditech | ⏳ |
| Admin panel: the automatic tests pass for all 37 screens in their first state. Dialogs and editors are not tested yet (they are not covered by this statement, which is for the public website and the portal). | Developer | ⏳ |
