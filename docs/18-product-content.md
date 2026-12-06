# 18 — Product content

Status: imported locally on 2026-12-06. Not yet committed.

All 23 catalogue products now have:
- the correct manufacturer, model number and SKU;
- Dutch and English texts: short description, full description, key features, intended use, safety, warranty;
- specifications;
- manufacturer photos and documents;
- related products.

The test product "123" was left as it is.

## 1. Where it lives and how to apply it

| What | Where |
|---|---|
| Content data (texts, specs, file addresses, sources) | `apps/api/prisma/content/products.ts` |
| Import script | `apps/api/prisma/seed/product-content.ts`, run with `npm run content:import` (in `apps/api`) |
| Check of the data | `apps/api/test/product-content.test.ts` |

**Running the import:**

- Run it after `npm run db:seed` and `npm run assets:import`, on every environment, including production.
- It is safe to repeat. Files are reused by their source address. Texts, specifications, model numbers and SKUs are only filled where they are empty, so later changes made in the admin are kept.
- `npm run content:import -- --overwrite` forces the file's version back over admin edits.

**How files are handled:**

- Every downloaded file goes through the normal upload pipeline: type check by content, malware scan, and images re-encoded without metadata.
- Each file keeps its original address in `media.source_url`.
- The main image is the first manufacturer photo. Older images from fermeditech.nl stay after it.
- New documents are published and public. Each records its language: English, Dutch, or empty for a multilingual manual.

**Rules followed:**
- Every figure comes from the manufacturer's own published data, read on 2026-12-06. Where sources disagree, the most recent EU/230 V source was used (§4).
- No medical claims. The texts describe what the device does; settings are always "as prescribed by your physician". Every product says it is not intended to sustain life (as the manuals state).
- Text specification values are shown unchanged in both languages. They contain only numbers, units and symbols:
  - ≤ means "up to" and ≈ means "about";
  - 1× / 2× means one or two batteries.

  The website shows decimals with a comma on the Dutch pages (`fmtSpec` in `apps/web/src/lib/catalogue.ts`).
- SKU scheme: `FMT-<brand>-<model>` (agreed with the client; replaceable at any time in the admin).
- Addresses (slugs) were not changed. They are managed by the server and are kept once made. So the English address of "Caire liquid oxygen reservoirs and strollers" stays `caire-vloeibare-zuurstofreservoirs-en-strollers`, and "DeVilbiss iGo2" stays `drive-devilbiss-igo2`.
- Not changed: availability, active/inactive, sale/rental/maintenance switches. Those are business decisions for the client.

## 2. Manufacturer changes

- **Nidek Nuvo Lite:** moved from "GCE Healthcare" to a new manufacturer, "Nidek Medical". The Nuvo Lite is made by Nidek Medical Products (Birmingham, AL, USA), not GCE.
- **DeVilbiss iGo2:** moved from "Drive DeVilbiss" to "DeVilbiss" and renamed to match the other DeVilbiss products. "Drive DeVilbiss" had no products left and was set to Inactive, not deleted.
- **Base seed:** `prisma/seed/catalogue.ts` uses the new manufacturers, so fresh installs match.
- **Unchanged:** AirSep (Focus, Intensity), SeQual (Eclipse 5) and Caire (VisionAire 5, liquid oxygen) stay as separate brands. All three belong to CAIRE Inc. today.

## 3. Per product

Images and documents: **new** means added from the manufacturer. The old fermeditech.nl image and Dutch manual were kept on every product that had them.

| Product | Manufacturer | Model | SKU | New images | New documents | Main sources |
|---|---|---|---|---|---|---|
| VisionAire 5 | Caire | — | FMT-CAI-VA5 | 0 (1) | Cut sheet ML-CONC0082, manual MN238 | [cut sheet](https://files.caireinc.com/CutSheets-Lit/ML-CONC0082.pdf), [product page](https://www.caireinc.com/product/airsep-visionaire/), Dutch manual |
| Invacare Perfecto2 V | Invacare | Perfecto2 V | FMT-INV-PERFECTO2V | 2 | Brochure, EN manual, declaration of conformity | [sales brochure](https://www.dhcare.com/sites/dhc/files/csv_migration/product_docs/sales_docs/DSAL002796_2P%20Perfecto2V_EU.pdf), [product page](https://www.dhcare.com/respiratory-care/5l-stationary-oxygen-concentrator/invacare-perfecto2-v-oxygen-contentrator) |
| Invacare Platinum 9 | Invacare | Platinum 9 | FMT-INV-PLATINUM9 | 1 | Brochure, EN manual, declaration of conformity | [sales brochure](https://www.dhcare.com/sites/dhc/files/csv_migration/product_docs/sales_docs/DSAL005616_2P%20Platinum9_EU.pdf), [product page](https://www.dhcare.com/respiratory-care/9l-stationary-oxygen-concentrator/invacare-platinum9-oxygen-contentrator) |
| Kröber O2 4.0 | Kröber | Kröber O2 Version 4.0 | FMT-KRO-O2V4 | 0 (2) | — (3) | Kröber IFU TD070108 DE/EN §5, Dutch manual |
| DeVilbiss Compact 525 | DeVilbiss | 525KS | FMT-DEV-525KS | 4 | Sell sheet, multilingual manual (incl. NL), MDR declaration | [Drive Medical DE](https://drivemedical.de/de/produkte/atemwegstherapie/sauerstofftherapie/productdetail/compact-525ks), [Drive Medical UK](https://drivemedical.co.uk/respiratory/oxygen-therapy/5-litre-oxygen-concentrator), Dutch manual |
| Philips Respironics EverFlo | Philips Respironics | 230 V models 1020006–1020011 | FMT-PHI-EVERFLO | 1 | — (4) | [Philips specifications](https://www.philips.com.au/healthcare/product/HC0044000/everflo-home-oxygen-system/specifications), Dutch manual ch. 5 (230 V values) |
| AirSep Intensity 8 L / 10 L | AirSep | AS099-101 (10 L) | FMT-AIR-INTENSITY | 2 | Cut sheet ML-CONC0084, multilingual manual MN239-C4 | [product page](https://www.caireinc.com/product/newlife-intensity/), [cut sheet](https://files.caireinc.com/CutSheets-Lit/ML-CONC0084.pdf) |
| Inogen At Home | Inogen | GS-100 | FMT-INO-GS100 | 0 (5) | — (5) | Inogen At Home user manual ch. 9, Dutch manual |
| Nidek Nuvo Lite | Nidek Medical | 925 (5 L) / 935 (3 L) | FMT-NID-NUVOLITE | 1 | Specification card | [Nidek products](https://nidekmedical.com/products/), [spec card](https://nidekmedical.com/wp-content/uploads/2024/10/2010-8422-rev-c-nuvo-lite-family-postcard.pdf) |
| AngelBiss FreeAir 5L | AngelBiss | — | FMT-ANG-FREEAIR5 | 0 | — | None available (6) |
| Inogen One G5 | Inogen | IS-500 | FMT-INO-IS500 | 1 | Spec sheet, IFU EN/NL/FR/DE | [spec sheet](https://cdn.inogen.com/wp-content/uploads/2024/09/Inogen-One-G5-Spec-Sheet.pdf), [provider page](https://provider.inogen.com/en/products/inogen-one-g5-system) |
| Inogen One G3 | Inogen | IO-300 | FMT-INO-IO300 | 0 (5) | EN manual, G2/G3 brochure | [brochure MKT-0302E](https://www.inogen.com/pdf/MKT-0302EHMEBrochure.pdf), [manual](https://www.inogen.com/pdf/G3_USER_MANUAL_eng.pdf), Dutch manual ch. 8 |
| Inogen One G2 | Inogen | IO-200 | FMT-INO-IO200 | 0 (5) | G2/G3 brochure (7) | [brochure MKT-0302E](https://www.inogen.com/pdf/MKT-0302EHMEBrochure.pdf), Dutch manual |
| GCE Zen-O | GCE Healthcare | RS-00500 | FMT-GCE-RS00500 | 5 | — (8) | GCE spec sheet DL-00477 (1/2025), [technical information](https://www.gcegroup.com/en/zen-o-technical-information) |
| SeQual Eclipse 5 | SeQual | — | FMT-SEQ-ECLIPSE5 | 5 | Cut sheet ML-CONC0148 (9) | [cut sheet](https://files.caireinc.com/CutSheets-Lit/ML-CONC0148.pdf), [product page](https://www.caireinc.com/product/eclipse-5/) |
| DeVilbiss iGo2 | DeVilbiss | 125K | FMT-DEV-125K | 5 | Leaflet, EN manual, MDR declaration | [Drive Medical UK](https://drivemedical.co.uk/respiratory/oxygen-therapy/igo2), [Drive Medical DE](https://drivemedical.de/de/produkte/atemwegstherapie/sauerstofftherapie/productdetail/igo2-k-bt) |
| DeVilbiss iGo | DeVilbiss | — | FMT-DEV-IGO | 0 | — | None (no longer offered) |
| Invacare SOLO2 | Invacare | TPO100B | FMT-INV-TPO100B | 1 | Brochure, multilingual manual (incl. NL) | [sales brochure](https://www.dhcare.com/sites/dhc/files/csv_migration/product_docs/sales_docs/DSAL001937_4P_SOLO_EU.pdf), [product page](https://www.dhcare.com/respiratory-care/portable-oxygen-concentrator/solo2) |
| AirSep Focus | AirSep | — | FMT-AIR-FOCUS | 0 (5) | — (the existing manual is this one; language set to English) | [manual MN170-1](https://www.caireinc.com/wp-content/uploads/CAIRE_FocusUserManual.pdf) |
| Invacare HomeFill II | Invacare | IOH200AW | FMT-INV-IOH200AW | 1 | Brochure, EN manual, compressor declaration | [sales brochure](https://www.dhcare.com/sites/dhc/files/csv_migration/product_docs/sales_docs/DSAL004398_4P%20Homefill2_EU.pdf), [product page](https://www.dhcare.com/respiratory-care/oxygen-compressor-and-oxygen-bottles/invacare-homefill-ii-oxygen-compressor-cylinders) |
| HomeFill cylinders | Invacare | — | FMT-INV-HFCYL | 0 | HomeFill II brochure (cylinder times), NL/FR cylinder manual, declaration | same as HomeFill II |
| DeVilbiss iFill | DeVilbiss | 535I | FMT-DEV-535I | 4 | Multilingual manual (incl. NL), MDR declaration | [Drive Medical DE](https://drivemedical.de/de/produkte/atemwegstherapie/sauerstofftherapie/productdetail/ifill) |
| Caire liquid oxygen reservoirs and strollers | Caire | — | FMT-CAI-LOX | 3 (10) | Sprint & Stroller cut sheet, multilingual manual MN236-C4 | [reservoirs](https://www.caireinc.com/product/liquid-o2-reservoirs/), [Sprint & Stroller](https://www.caireinc.com/product/caire-sprint-and-stroller/), [cut sheet](https://files.caireinc.com/CutSheets-Lit/ML-LOX0014.pdf) |

Notes:
1. caireinc.com only has 371 px photos of the VisionAire 5, smaller than the current 450 px image, so none were added.
2. kroeber.de only shows a 213 px image.
3. The Kröber IFU and datasheet are only hosted by dealers, not on kroeber.de, so they were not attached. The values were taken from the IFU.
4. The Philips EverFlo spec sheet refused download (HTTP 403).
5. Discontinued Inogen and AirSep models have no photos or files left on the manufacturer sites. The fermeditech.nl image and manual remain.
6. angelbiss.com did not respond. Only the 5 L/min class from the product name is shown, with a short text pointing to Fermeditech's service.
7. The G2 technical manual on inogen.com is marked "confidential and proprietary", so it is not published. It was only used as a reference.
8. The Zen-O spec sheet was only reachable through Air Liquide's site, and the GCE Medical site returned "too many requests". Values come from the spec sheet; no file was attached.
9. Both Eclipse 5 manual links on caireinc.com return 404. The existing Dutch manual remains.
10. The CAIRE liquid oxygen photos are small (371 px), but this product had no image at all.

## 4. Where sources disagree (choice made)

- **Inogen One G3 settings:** the older English manual says 4 settings (1–4), <42 dBA. The Dutch manual and brochure MKT-0302E say 5 settings, 39 dBA. The newer data was used.
- **Inogen One G2 settings:** the 2012 technical manual says 5 settings and 7.25 lb. The Dutch manual and the brochure say 6 settings and 3.18 kg. The newer data was used.
- **Inogen model numbers:**
  - G5 uses the catalogue number IS-500 (Inogen's spec sheet).
  - G3 and G2 use the concentrator numbers IO-300 and IO-200 from the Dutch manuals. The brochure lists the systems as IS-300 and IS-200.
- **NewLife Intensity 10:** the cut sheet says 58 dB(A) and 600 W; the current product page says 55 dB(A) and 590 W. The product page was used.
- **DeVilbiss Compact 525 sound level:**
  - Drive Medical DE (230 V / 50 Hz) and the Dutch manual say 40 dB(A).
  - Drive Medical UK says "approx. 50 dBA".
  - The 230 V value was used.
- **Philips EverFlo:** the Philips website shows the 120 V version (350 W). The Dutch manual gives the 230 V models 1020006–1020011 (290 W, 14.1 kg). The 230 V values were used.
- **GCE Zen-O weight:** the 2025 spec sheet says 4.3 kg with one 8-cell battery; the older technical page says 4.66 kg without bag and cart. The spec sheet was used.
- **Kröber noise:** 31.1 dB(A) by the German MDS-Hi method, 37.7 dB(A) at 3 L/min by ISO 80601-2-69. The ISO value is in the specification table; both are in the text.

## 5. Safety notices and product status (for the client)

**Kröber O2 / O2 Version 4.0: urgent field safety notice FSN4680 (FSCA4680), 3 July 2026.**
- Covers REF KRO2.00 and REF KR4.00. Affected serial numbers are listed in annex B; units were produced in March–June 2026.
- Distributors must:
  - take affected units out of use;
  - supply a replacement by 17 July 2026;
  - send the units back to Kröber for rework;
  - return the response form by 30 August 2026.
- Until then, users must follow a check procedure before each use.
- Sources: [Danish authority](https://laegemiddelstyrelsen.dk/da/udstyr/sikkerhedsmeddelelser/2026/07/krober-medizintechnik-gmbh-informerer-om-fejl-ved-krober-o2-version-40,-der-kraever-korrektion-og-instruktion-i-anvendelse/~/media/08E31CEE39F94594B5A8996C5C0FCA2B.ashx), [Region Skåne copy](https://vardgivare.skane.se/siteassets/1.-vardriktlinjer/hjalpmedel/sortiment/medicinsk-behandling---fillistning/dokument-och-lankar/sakerhetsmeddelande-till-marknaden-oxygenkoncentrater-krober-o2-version-4.0.pdf).
- Action: Fermeditech should check its Kröber units against the serial list.

**Invacare Perfecto2 V:** Invacare publishes a "Service Manual – PE Valve Field Action" (DTEC013069) on the product page. It is a service document and was not attached to the public page.

**Discontinued:**
- dhcare.com (Invacare) marks the **Platinum 9, Perfecto2 V, SOLO2 and HomeFill II** as "Discontinued product".
- The Inogen One G2 and G3, AirSep Focus, DeVilbiss iGo and Inogen At Home are no longer on their manufacturers' current product pages.

The website texts do not mention discontinuation. Whether to keep selling, renting or only servicing these products is for the client to decide (availability and active/inactive were left unchanged).

## 6. Related products

Links are stored in both directions:

- **RELATED:** the Inogen family; comparable 5-litre stationary concentrators; high-flow concentrators (Platinum 9 ↔ Intensity); portable alternatives.
- **COMPATIBLE:**
  - HomeFill II ↔ Platinum 9 and Perfecto2 V;
  - HomeFill cylinders ↔ HomeFill II (shown as an accessory of HomeFill II);
  - iFill ↔ Compact 525 (the 525 has the auxiliary port for transfill systems).
- **VARIANT:** iGo ↔ iGo2.

The website only shows related products that are active and visible.
