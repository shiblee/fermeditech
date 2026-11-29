# 01 — Reference Website Audit (fermeditech.nl)

Audit date: 2026-11-29. Source: public pages of https://www.fermeditech.nl/ only. No private system was accessed.

## 1. Company and contact data (as published)

| Field | Value on site | Status |
|---|---|---|
| Legal name | Fermeditech B.V. (footer: "Fermeditech bv") | Confirm exact spelling |
| Visitor address | Antennestraat 72, 1322 AS Almere | Confirmed on site |
| 24/7 breakdown service | 036 230 28 98 | Confirmed on site |
| Holiday delivery | 036 230 28 98 · ots@fermeditech.nl | Confirmed on site |
| Customer service | 036 230 28 66 · info@fermeditech.nl | Confirmed on site |
| Opening hours | Mon–Fri 09:00–17:00 · Sat–Sun by appointment | Confirmed on site |
| KvK / VAT number | Not published | **Client to supply** |
| Social media | Facebook, Twitter, YouTube labels without URLs | **Client to supply URLs** |

All values are seeded as admin-editable settings, never hard-coded.

## 2. Existing pages and URL mapping (for redirects)

| Old URL | Content state | New NL route | New EN route |
|---|---|---|---|
| `/` | Live | `/nl` | `/en` |
| Over ons (no URL) | Missing | `/nl/over-ons` | `/en/about-us` |
| `/onderhoud-en-reparatie/` | Live | `/nl/diensten/onderhoud-en-reparatie` | `/en/services/maintenance-and-repair` |
| `/vakantieleveringen/` | Live | `/nl/vakantielevering` | `/en/holiday-oxygen` |
| `/met-zuurstof-op-vakantie/` | Not audited | `/nl/vakantielevering` | `/en/holiday-oxygen` |
| `/storingsdienst/` | Live | `/nl/diensten/storingsdienst` | `/en/services/breakdown-service` |
| `/verkoop-en-verhuur/` | Live | `/nl/diensten/verkoop-en-verhuur` | `/en/services/sales-and-rental` |
| `/trainingen/` | Live | `/nl/diensten/trainingen` | `/en/services/training` |
| `/advies-op-maat/` | **Lorem ipsum only** | `/nl/diensten/advies-op-maat` | `/en/services/customized-advice` |
| `/fit-to-fly/` | Live | `/nl/fit-to-fly` | `/en/fit-to-fly` |
| `/certificaten/` | Live | `/nl/certificaten` | `/en/certificates` |
| `/mdr-regelgeving/` | Live | `/nl/mdr-regelgeving` | `/en/medical-device-regulation` |
| `/ondersteuning/` | **Lorem ipsum only** | `/nl/ondersteuning` | `/en/support` |
| `/sport-en-welzijn/` | Live | `/nl/sport-en-welzijn` | `/en/sports-and-wellness` |
| `/contact-informatie/` | Live | `/nl/contact` | `/en/contact` |
| `/privacy-policy/` | Live but cites the repealed *Wbp* | `/nl/privacybeleid` | `/en/privacy-policy` |
| Algemene voorwaarden (no URL) | Missing | `/nl/algemene-voorwaarden` | `/en/terms-and-conditions` |
| `/clients/` (Klantenportaal) | Not audited (private) | `/nl/klantenportaal` | `/en/customer-portal` |
| `/hartingbank/`, `/test/`, `/visualizer-demo-page/`, `/elementor-2946/` | Test/legacy pages | 301 → `/nl` (after client confirms) | — |

## 3. Product catalogue (19 items on homepage)

Manual and image files are hosted under `/wp-content/uploads/2025/07/`. The client has authorized reuse, so the import script `apps/api/prisma/seed/reference-assets.ts` downloads them into the media library and records the source URL.

| # | Name on site | Manufacturer | Category | Availability | Manual |
|---|---|---|---|---|---|
| 1 | Visionaire 5 | Caire (AirSep) | Stationary | In stock | Visionaire-NL.pdf |
| 2 | Invacare Perfecto2 V | Invacare | Stationary (verify) | In stock | DTEC012034_NL_UM_Perfecto2V… |
| 3 | Invacare Platinum 9 | Invacare | Stationary (verify) | In stock | DTEC004264__zuurstof_-_platinum9.pdf |
| 4 | Kröber O2 4.0 | Kröber (verify) | Stationary (verify) | In stock | D.SPEC_.02.G-Krober-O2… |
| 5 | DeVilbiss Compact 525 | DeVilbiss | Stationary (verify) | In stock | Devilbiss-Compact-525-handleiding.pdf |
| 6 | Philips Respironics EverFlo | Philips Respironics | Stationary (verify) | In stock | Philips-EverFlo… |
| 7 | AirSep Intensity 8 L / 10 L | AirSep (Caire) | Stationary (verify) | In stock | AirsepIntensity10UserManual.pdf |
| 8 | Inogen At Home | Inogen | Stationary | In stock | inogen-at-home-gebruiksaanwijzing.pdf |
| 9 | Inogen One G5 | Inogen | Portable (verify) | In stock | Inogen-G5-handleiding.pdf |
| 10 | Inogen One G3 | Inogen | Portable (verify) | In stock | G3-User-Manual-Yellow-LED-DU-web.pdf |
| 11 | Inogen One G2 | Inogen | Portable | In stock | inogen-one-g2-gebruiksaanwijzing… |
| 12 | GCE Zen-O | GCE Healthcare | Portable | In stock | GCE-Zen-O-handleiding.pdf |
| 13 | SeQual Eclipse 5 | AirSep / SeQual (verify) | Portable | In stock | Airsep-Sequal-eclipse-5-handleiding.pdf |
| 14 | Drive DeVilbiss iGo2 | Drive DeVilbiss | Portable | Limited stock | DriveDevilbissiGo2UserManual.pdf |
| 15 | Invacare SOLO2 | Invacare | Portable | Limited stock | INVACARE_TPO100B.pdf |
| 16 | AirSep Focus | AirSep (Caire) | Portable | Limited stock | Airsep-focus_Manual.pdf |
| 17 | DeVilbiss iFill | DeVilbiss | Filling system | In stock | DeVilbiss-iFill-handleiding.pdf |
| 18 | Invacare HomeFill II | Invacare | Filling system | In stock | invacare-homefill-2-handleiding.pdf |
| 19 | HomeFill cylinders | Invacare (verify) | Cylinders | In stock | none published |

"(verify)" = the reference site does not state it explicitly. Records are imported in **draft** status with a `needsVerification` flag. Nothing is published until a Product Manager confirms names, categories and specifications against the manufacturer documentation.

No technical specifications are imported. The reference site gives only a few numbers in its marketing text (for example "2086 g" for the G5), and the spec forbids unverified specifications.

## 4. Supported repair equipment (separate catalogue)

As listed on the homepage, with spelling to be normalised:

Airsep VisionAire 5 · Invacare Perfecto2 · Kröber O2 4.0 · DeVilbiss Compact 525KS · Philips Respironics EverFlo · Invacare Platinum 9 · AirSep Intensity 8/10 L · GCE Nidek Nuvo Lite · Inogen At Home · AngelBiss FreeAir 5L · Inogen One G2 · Inogen One G3 HF · Inogen One G5 · GCE Zen-O · SeQual Eclipse 5 · Invacare Solo 2 · AirSep Focus · DeVilbiss iGo · Drive DeVilbiss iGo2.

Liquid oxygen and filling: Caire liquid oxygen reservoirs & strollers · Invacare HomeFill system · DeVilbiss iFill.

## 5. Content findings that need client action

1. **Advies op maat** and **Ondersteuning** contain only Lorem ipsum. Approved copy is needed.
2. **Over ons** and **Algemene voorwaarden** are not published. Approved copy is needed.
3. The **privacy policy** cites the *Wet bescherming persoonsgegevens*, which was replaced by the GDPR/AVG in 2018. A legal rewrite is needed.
4. The homepage mentions **"NEN 3140 en ISO 9001 procedures en certificaat"**. Certificate copies and scope must be supplied before we publish any certification claim (spec §32).
5. **Storingsdienst** says it can respond "in elke regio" but gives no response time. We will not publish any response-time promise until the client defines one (spec §11).
6. **Holiday delivery**: the site states "door heel Nederland inclusief de Waddeneilanden" and "24/7 beschikbaar". No foreign countries are listed. The destination list will be admin-managed.
7. **Fit to Fly** gives concrete limits (FAA sticker, 40×30×20 cm, 10 kg, 100 Wh, battery lasting 1.5× the flight time, declaration issued no more than 7 days before departure). A Medical Content Reviewer must approve these before republishing, because airline rules change.
8. Device-registration and customer-portal back-ends were not accessible. Their workflows in this project are **proposals** and must be validated with the client.
