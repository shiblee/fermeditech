// Product content: specifications, Dutch and English texts, images, documents and related products.
// Every figure comes from the manufacturer's own published data; the source of each product is listed in
// `sources` and every downloaded file keeps its address in media.source_url. Documented in docs/18-product-content.md.
// Applied by prisma/seed/product-content.ts (npm run content:import).

export type SpecKey =
  | "weight" | "dimensions" | "continuous_flow_max" | "pulse_settings" | "oxygen_concentration"
  | "battery_runtime" | "power_consumption" | "noise_level" | "faa_approved";

export type DocType = "MANUAL" | "DATASHEET" | "CERTIFICATE" | "BROCHURE" | "OTHER";
export type RelType = "RELATED" | "ACCESSORY" | "SPARE_PART" | "COMPATIBLE" | "VARIANT";

export interface Texts {
  name: string;
  shortDescription: string;
  fullDescription: string; // allow-listed HTML
  keyFeatures: string[];
  intendedUse: string;
  safetyInfo: string;
  warrantyInfo: string;
}

export interface ProductContent {
  /** The product's original (seeded) name: its Dutch address is made from it. */
  key: string;
  manufacturer: string;
  modelNumber: string | null;
  sku: string;
  nl: Texts;
  en: Texts;
  /** Values for the specification types. Text values are shown unchanged in every language, so they hold
   *  only numbers, units and symbols (≤ up to, ≈ about, 1× / 2× one or two batteries); details go in the texts. */
  specs: Partial<Record<SpecKey, number | string | boolean>>;
  /** Official product photos, first one becomes the main image. */
  images: string[];
  documents: { url: string; type: DocType; locale: string | null; title: { nl: string; en: string } }[];
  /** Language of the manual already imported from the old website, when it was not recorded. */
  existingManualLocale?: string | null;
  related: { key: string; type: RelType }[];
  sources: string[];
}

// ------------------------------------------------------------------ shared texts

const SAFETY = {
  nl: "Zuurstof maakt materialen sneller brandbaar. Rook niet en gebruik geen open vuur, kaarsen of gasfornuis in de buurt van het apparaat of de neusbril. Gebruik geen olie, vet of producten op basis van vaseline op of bij het apparaat en op uw gezicht. Plaats het apparaat in een goed geventileerde ruimte, houd de luchtinlaat en -uitlaat vrij en zet het niet in een kast of afgesloten ruimte. Gebruik alleen de door uw arts voorgeschreven instelling. Lees de gebruiksaanwijzing vóór gebruik en neem contact op met Fermeditech als een alarm afgaat dat u niet kunt verhelpen.",
  en: "Oxygen makes materials burn more easily. Do not smoke and do not use open flames, candles or a gas cooker near the device or the nasal cannula. Do not use oil, grease or petroleum-based products on or near the device or on your face. Place the device in a well-ventilated room, keep the air inlet and outlet clear and do not put it in a cupboard or enclosed space. Only use the setting prescribed by your physician. Read the user manual before use and contact Fermeditech if an alarm sounds that you cannot resolve.",
};
const SAFETY_PORTABLE = {
  nl: SAFETY.nl + " Laad de accu alleen met de meegeleverde voedingen. Vraag vóór een vliegreis bij de luchtvaartmaatschappij na welke regels gelden voor draagbare zuurstofconcentratoren en hoeveel accucapaciteit u moet meenemen.",
  en: SAFETY.en + " Only charge the battery with the supplied power supplies. Before a flight, ask the airline which rules apply to portable oxygen concentrators and how much battery capacity you need to bring.",
};
const SAFETY_FILL = {
  nl: SAFETY.nl + " Vul alleen cilinders die de fabrikant voor dit systeem heeft goedgekeurd en die niet beschadigd of over de keuringsdatum zijn. Laat een gevulde cilinder niet in een warme auto of in de zon liggen en zet hem rechtop of liggend vast tijdens vervoer.",
  en: SAFETY.en + " Only fill cylinders the manufacturer has approved for this system and that are undamaged and within their test date. Do not leave a filled cylinder in a hot car or in the sun, and secure it upright or lying down during transport.",
};
const SAFETY_LOX = {
  nl: "Vloeibare zuurstof is zeer koud (circa −183 °C) en kan bij aanraking bevriezingsletsel geven. Raak bevroren delen niet aan en draag bij het vullen de voorgeschreven bescherming. Zuurstof maakt materialen sneller brandbaar: rook niet, gebruik geen open vuur en geen olie of vet in de buurt. Plaats het reservoir rechtop in een goed geventileerde ruimte. Vullen gebeurt volgens de gebruiksaanwijzing van CAIRE en de instructies van uw zuurstofleverancier.",
  en: "Liquid oxygen is extremely cold (about −183 °C) and can cause frostbite on contact. Do not touch frosted parts and wear the prescribed protection when filling. Oxygen makes materials burn more easily: do not smoke, and keep open flames, oil and grease away. Keep the reservoir upright in a well-ventilated room. Fill according to the CAIRE user manual and the instructions of your oxygen supplier.",
};
const USE_STATIONARY = {
  nl: "Levert extra zuurstof aan mensen die op voorschrift van een arts zuurstof gebruiken, thuis of in een zorginstelling. Het apparaat is niet bedoeld als levensondersteunend apparaat. Gebruik het alleen met de voorgeschreven flowinstelling.",
  en: "Supplies supplemental oxygen to people who use oxygen on a physician's prescription, at home or in a care facility. The device is not intended to sustain or support life. Only use it at the prescribed flow setting.",
};
const USE_PORTABLE = {
  nl: "Levert extra zuurstof aan mensen die op voorschrift van een arts zuurstof gebruiken, thuis, onderweg en op reis. Het apparaat is niet bedoeld als levensondersteunend apparaat. Gebruik het alleen met de voorgeschreven instelling.",
  en: "Supplies supplemental oxygen to people who use oxygen on a physician's prescription, at home, on the move and when travelling. The device is not intended to sustain or support life. Only use it at the prescribed setting.",
};
const WARRANTY_FMT = {
  nl: "De garantie- en servicevoorwaarden van Fermeditech bij koop of huur staan in uw offerte. Fermeditech verzorgt onderhoud en reparatie.",
  en: "Fermeditech's warranty and service terms for purchase or rental are stated in your quotation. Fermeditech carries out maintenance and repair.",
};
const w = (nl: string, en: string) => ({ nl: `${nl} ${WARRANTY_FMT.nl}`, en: `${en} ${WARRANTY_FMT.en}` });

const DRIVE_DE = "https://drivemedical.de/ALL_PRODUCT_Media/RESPIRATORY/Oxygen/";
const DH = "https://www.dhcare.com/sites/dhc/files/csv_migration/";
const CAIRE_UP = "https://www.caireinc.com/wp-content/uploads/";

// ------------------------------------------------------------------ products

const items: Omit<ProductContent, "nl" | "en">[] = [];
const texts: Record<string, { nl: Texts; en: Texts }> = {};
const add = (p: Omit<ProductContent, "nl" | "en">, t: { nl: Texts; en: Texts }) => {
  items.push(p);
  texts[p.key] = t;
};

// ---------- Stationary concentrators

{
  const W = w("CAIRE geeft 3 jaar garantie op het apparaat (zie de garantieverklaring van CAIRE).", "CAIRE gives a 3-year warranty on the device (see the CAIRE warranty statement).");
  add({
    key: "VisionAire 5", manufacturer: "Caire", modelNumber: null, sku: "FMT-CAI-VA5",
    specs: { weight: 13.6, dimensions: "52.8 × 35.8 × 29.2", continuous_flow_max: 5, oxygen_concentration: "90 (+5.5 / −3)", power_consumption: 290, noise_level: 39 },
    images: [], // the photos on caireinc.com are 371 px wide, smaller than the current image
    documents: [
      { url: "https://files.caireinc.com/CutSheets-Lit/ML-CONC0082.pdf", type: "DATASHEET", locale: "en", title: { nl: "Productblad VisionAire 5 (Engels)", en: "VisionAire 5 cut sheet" } },
      { url: "https://files.caireinc.com/Manuals/MN238_F.pdf", type: "MANUAL", locale: "en", title: { nl: "Gebruiksaanwijzing VisionAire (Engels)", en: "VisionAire user manual" } },
    ],
    related: [{ key: "Invacare Perfecto2 V", type: "RELATED" }, { key: "DeVilbiss Compact 525", type: "RELATED" }, { key: "Philips Respironics EverFlo", type: "RELATED" }, { key: "AirSep Intensity 8 L / 10 L", type: "RELATED" }],
    sources: ["https://files.caireinc.com/CutSheets-Lit/ML-CONC0082.pdf", "https://www.caireinc.com/product/airsep-visionaire/", "Dutch user manual (fermeditech.nl/wp-content/uploads/2025/07/Visionaire-NL.pdf)"],
  }, {
    nl: {
      name: "VisionAire 5",
      shortDescription: "Compacte, lichte stationaire zuurstofconcentrator van CAIRE met een continue flow van 1 tot 5 liter per minuut en een laag geluidsniveau van 39 dB(A).",
      fullDescription: "<p>De VisionAire 5 is een stationaire zuurstofconcentrator van CAIRE (merk AirSep) voor gebruik thuis. Het apparaat haalt zuurstof uit de omgevingslucht en levert een continue flow van 1,0 tot 5,0 liter per minuut. Met een gewicht van 13,6 kg en een stroomverbruik van 290 W bij alle flowinstellingen is het een van de lichtere 5-literconcentratoren.</p><h3>Eigenschappen</h3><ul><li>Continue flow van 1,0 tot 5,0 l/min, zuurstofconcentratie 90% (+5,5 / −3%)</li><li>Geluidsniveau 39 dB(A)</li><li>Stroomverbruik 290 W bij alle flowinstellingen</li><li>Slangen tot 15,2 m lengte mogelijk</li><li>Urenteller met lcd-scherm en alarmen voor storingen</li><li>Leverbaar met of zonder zuurstofmonitor, die alarm geeft bij een concentratie onder 82%</li><li>Geen verplicht preventief onderhoud volgens de fabrikant; het inlaatfilter maakt u zelf schoon</li></ul><p>Afmetingen: 52,8 × 35,8 × 29,2 cm. Gewicht: 13,6 kg.</p>",
      keyFeatures: ["Continue flow 1,0–5,0 l/min", "Slechts 13,6 kg", "39 dB(A)", "290 W bij alle flowinstellingen", "Optionele zuurstofmonitor (alarm onder 82%)", "3 jaar fabrieksgarantie"],
      intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "VisionAire 5",
      shortDescription: "Compact, lightweight stationary oxygen concentrator by CAIRE with continuous flow from 1 to 5 litres per minute and a low sound level of 39 dB(A).",
      fullDescription: "<p>The VisionAire 5 is a stationary oxygen concentrator by CAIRE (AirSep brand) for use at home. It takes oxygen from room air and delivers a continuous flow of 1.0 to 5.0 litres per minute. Weighing 13.6 kg and using 290 W at every flow setting, it is one of the lighter 5-litre concentrators.</p><h3>Features</h3><ul><li>Continuous flow from 1.0 to 5.0 L/min, oxygen concentration 90% (+5.5 / −3%)</li><li>Sound level 39 dB(A)</li><li>Power consumption 290 W at all flow rates</li><li>Tubing up to 15.2 m long can be used</li><li>Hour meter with LCD display and fault alarms</li><li>Available with or without an oxygen monitor that alarms below 82% concentration</li><li>No required preventive maintenance according to the manufacturer; you clean the intake filter yourself</li></ul><p>Dimensions: 52.8 × 35.8 × 29.2 cm. Weight: 13.6 kg.</p>",
      keyFeatures: ["Continuous flow 1.0–5.0 L/min", "Only 13.6 kg", "39 dB(A)", "290 W at all flow rates", "Optional oxygen monitor (alarm below 82%)", "3-year manufacturer's warranty"],
      intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Invacare: geen gepland onderhoud door de leverancier gedurende 3 jaar; filters vervangen wanneer nodig.", "Invacare: no scheduled provider maintenance for 3 years; replace filters as required.");
  add({
    key: "Invacare Perfecto2 V", manufacturer: "Invacare", modelNumber: "Perfecto2 V", sku: "FMT-INV-PERFECTO2V",
    specs: { weight: 18.2, dimensions: "58.5 × 38.0 × 30.5", continuous_flow_max: 5, oxygen_concentration: "87–96", power_consumption: 320, noise_level: 40 },
    images: [`${DH}pictures/MPIC015525_PERFECTO2V%20CV02.jpg`, `${DH}pictures/MPIC015524_Perfecto2v1600x550.jpg`],
    documents: [
      { url: `${DH}product_docs/sales_docs/DSAL002796_2P%20Perfecto2V_EU.pdf`, type: "BROCHURE", locale: "en", title: { nl: "Brochure Perfecto2 V (Engels)", en: "Perfecto2 V sales brochure" } },
      { url: `${DH}product_docs/technical_docs/DTEC011292_1195056-print.pdf`, type: "MANUAL", locale: "en", title: { nl: "Gebruiksaanwijzing Perfecto2 V (Engels)", en: "Perfecto2 V user manual" } },
      { url: `${DH}product_docs/quality_docs/DQUA004144_Perfecto2V_Declaration%20of%20Conformity.pdf`, type: "CERTIFICATE", locale: "en", title: { nl: "EU-conformiteitsverklaring Perfecto2 V", en: "Perfecto2 V EU declaration of conformity" } },
    ],
    related: [{ key: "Invacare HomeFill II", type: "COMPATIBLE" }, { key: "Invacare Platinum 9", type: "RELATED" }, { key: "VisionAire 5", type: "RELATED" }, { key: "Kröber O2 4.0", type: "RELATED" }],
    sources: [`${DH}product_docs/sales_docs/DSAL002796_2P%20Perfecto2V_EU.pdf`, "https://www.dhcare.com/respiratory-care/5l-stationary-oxygen-concentrator/invacare-perfecto2-v-oxygen-contentrator"],
  }, {
    nl: {
      name: "Invacare Perfecto2 V",
      shortDescription: "Stille, lichte 5-literzuurstofconcentrator van Invacare met SensO2-zuurstofsensor, geschikt om te combineren met het HomeFill-vulsysteem.",
      fullDescription: "<p>De Invacare Perfecto2 V is een stationaire zuurstofconcentrator voor thuisgebruik met een continue flow van 0,5 tot 5,0 liter per minuut. Het apparaat weegt 18,2 kg, verbruikt 320 W en maakt minder dan 40 dB(A) geluid.</p><h3>SensO2-zuurstofbewaking</h3><p>De ingebouwde SensO2-sensor meet continu de zuurstofconcentratie: groen boven 85% (normaal), geel tussen 73% en 85% (filter en flow controleren) en rood met geluidsalarm onder 73% (servicemonteur bellen).</p><h3>Eigenschappen</h3><ul><li>Continue flow 0,5–5,0 l/min, zuurstofconcentratie 87–96%</li><li>Minder dan 40 dB(A)</li><li>Alle bedieningsknoppen aan de voorkant</li><li>Geschikt voor het Invacare HomeFill-systeem om zelf zuurstofcilinders te vullen</li><li>Optionele kinderflowmeter van 50 tot 750 ml/min</li><li>Alarmen: stroomuitval (zonder batterij), lage flow, hoge en lage interne druk, oververhitting compressor</li><li>Geen gepland onderhoud gedurende 3 jaar</li></ul><p>Uitgangsdruk 34,5 kPa ±10%. Geschikt tot 1828 m hoogte. Elektrische aansluiting 230 V, 50 Hz.</p>",
      keyFeatures: ["Continue flow 0,5–5,0 l/min", "SensO2-zuurstofsensor", "Minder dan 40 dB(A)", "18,2 kg, 320 W", "Geschikt voor HomeFill", "3 jaar geen gepland onderhoud"],
      intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Invacare Perfecto2 V",
      shortDescription: "Quiet, lightweight 5-litre oxygen concentrator by Invacare with SensO2 oxygen sensor, compatible with the HomeFill filling system.",
      fullDescription: "<p>The Invacare Perfecto2 V is a stationary oxygen concentrator for home use with continuous flow from 0.5 to 5.0 litres per minute. It weighs 18.2 kg, uses 320 W and produces less than 40 dB(A).</p><h3>SensO2 oxygen monitoring</h3><p>The built-in SensO2 sensor continuously measures the oxygen concentration: green above 85% (normal), yellow between 73% and 85% (check filter and flow) and red with an audible alarm below 73% (call a service technician).</p><h3>Features</h3><ul><li>Continuous flow 0.5–5.0 L/min, oxygen concentration 87–96%</li><li>Less than 40 dB(A)</li><li>All controls on the front panel</li><li>Compatible with the Invacare HomeFill system for filling oxygen cylinders at home</li><li>Optional paediatric flowmeter from 50 to 750 ml/min</li><li>Alarms: battery-free power-loss alarm, low flow, high and low internal pressure, compressor high-temperature shutdown</li><li>No scheduled maintenance for 3 years</li></ul><p>Outlet pressure 34.5 kPa ±10%. For use up to 1828 m altitude. Electrical supply 230 V, 50 Hz.</p>",
      keyFeatures: ["Continuous flow 0.5–5.0 L/min", "SensO2 oxygen sensor", "Less than 40 dB(A)", "18.2 kg, 320 W", "HomeFill compatible", "No scheduled maintenance for 3 years"],
      intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Invacare: geen routinematig preventief onderhoud door de leverancier gedurende 3 jaar; filters vervangen wanneer nodig.", "Invacare: no provider routine preventive maintenance for 3 years; replace filters as required.");
  add({
    key: "Invacare Platinum 9", manufacturer: "Invacare", modelNumber: "Platinum 9", sku: "FMT-INV-PLATINUM9",
    specs: { weight: 24, dimensions: "67.0 × 46.7 × 36.5", continuous_flow_max: 9, oxygen_concentration: "87–96", power_consumption: 475, noise_level: 47 },
    images: [`${DH}pictures/MPIC016864_Invacare_Platinum9_oksygenkonsentrator.png`],
    documents: [
      { url: `${DH}product_docs/sales_docs/DSAL005616_2P%20Platinum9_EU.pdf`, type: "BROCHURE", locale: "en", title: { nl: "Brochure Platinum 9 (Engels)", en: "Platinum 9 sales brochure" } },
      { url: `${DH}product_docs/technical_docs/DTEC011296_1195054-print.pdf`, type: "MANUAL", locale: "en", title: { nl: "Gebruiksaanwijzing Platinum 9 (Engels)", en: "Platinum 9 user manual" } },
      { url: `${DH}product_docs/quality_docs/DQUA004146_Platinum_Declaration%20of%20Conformity.pdf`, type: "CERTIFICATE", locale: "en", title: { nl: "EU-conformiteitsverklaring Platinum 9", en: "Platinum 9 EU declaration of conformity" } },
    ],
    related: [{ key: "Invacare HomeFill II", type: "COMPATIBLE" }, { key: "AirSep Intensity 8 L / 10 L", type: "RELATED" }, { key: "Invacare Perfecto2 V", type: "RELATED" }],
    sources: [`${DH}product_docs/sales_docs/DSAL005616_2P%20Platinum9_EU.pdf`, "https://www.dhcare.com/respiratory-care/9l-stationary-oxygen-concentrator/invacare-platinum9-oxygen-contentrator"],
  }, {
    nl: {
      name: "Invacare Platinum 9",
      shortDescription: "Krachtige stationaire zuurstofconcentrator van Invacare met een flow tot 9 liter per minuut, voor gebruikers met een hoge zuurstofbehoefte.",
      fullDescription: "<p>De Invacare Platinum 9 is een hoge-flowconcentrator met een continue flow van 1 tot 9 liter per minuut en een zuurstofconcentratie van 87–96%. Het apparaat heeft een geïntegreerde handgreep en wielen, zodat het in huis eenvoudig te verplaatsen is.</p><h3>SensO2-zuurstofbewaking</h3><p>De SensO2-sensor bewaakt de zuurstofconcentratie: groen boven 85%, geel tussen 73% en 85% (filter en flow controleren), rood met geluidsalarm onder 73% (servicemonteur bellen).</p><h3>Eigenschappen</h3><ul><li>Continue flow 1–9 l/min</li><li>Aansluiting voor het Invacare HomeFill-systeem (bij een flow boven 5 l/min)</li><li>Filter zonder gereedschap bereikbaar via een klep aan de zijkant</li><li>Geluidsniveau onder 47 dB(A)</li><li>Geen routinematig preventief onderhoud gedurende 3 jaar</li><li>Voldoet aan ISO 80601-2-69:2014</li></ul><p>Afmetingen 67,0 × 46,7 × 36,5 cm, gewicht 24 kg, stroomverbruik 475 W (230 V, 50 Hz), uitgangsdruk 62 kPa, geschikt tot 1230 m hoogte.</p>",
      keyFeatures: ["Continue flow 1–9 l/min", "SensO2-zuurstofsensor", "HomeFill-aansluiting", "Onder 47 dB(A)", "Handgreep en wielen", "3 jaar geen preventief onderhoud"],
      intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Invacare Platinum 9",
      shortDescription: "Powerful stationary oxygen concentrator by Invacare with flow up to 9 litres per minute, for users with high oxygen needs.",
      fullDescription: "<p>The Invacare Platinum 9 is a high-flow concentrator with continuous flow from 1 to 9 litres per minute and an oxygen concentration of 87–96%. An integrated handle and casters make it easy to move around the home.</p><h3>SensO2 oxygen monitoring</h3><p>The SensO2 sensor monitors the oxygen concentration: green above 85%, yellow between 73% and 85% (check filter and flow), red with an audible alarm below 73% (call a service technician).</p><h3>Features</h3><ul><li>Continuous flow 1–9 L/min</li><li>Connection port for the Invacare HomeFill system (for flow above 5 L/min)</li><li>Filter accessible without tools through a side door</li><li>Sound level below 47 dB(A)</li><li>No provider routine preventive maintenance for 3 years</li><li>Complies with ISO 80601-2-69:2014</li></ul><p>Dimensions 67.0 × 46.7 × 36.5 cm, weight 24 kg, power consumption 475 W (230 V, 50 Hz), outlet pressure 62 kPa, for use up to 1230 m altitude.</p>",
      keyFeatures: ["Continuous flow 1–9 L/min", "SensO2 oxygen sensor", "HomeFill connection", "Below 47 dB(A)", "Handle and casters", "No preventive maintenance for 3 years"],
      intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Kröber Medizintechnik geeft fabrieksgarantie volgens de garantievoorwaarden van Kröber.", "Kröber Medizintechnik gives a manufacturer's warranty under Kröber's warranty terms.");
  add({
    key: "Kröber O2 4.0", manufacturer: "Kröber", modelNumber: "Kröber O2 Version 4.0", sku: "FMT-KRO-O2V4",
    specs: { weight: 17.4, dimensions: "53.5 × 20.3 × 52.0", continuous_flow_max: 5, oxygen_concentration: "93 ± 3 (0.1–4 L/min), 90 ± 3 (4–5 L/min)", power_consumption: 295, noise_level: 37.7 },
    images: [], // kroeber.de only shows a 213 px image
    documents: [],
    related: [{ key: "VisionAire 5", type: "RELATED" }, { key: "Invacare Perfecto2 V", type: "RELATED" }, { key: "DeVilbiss Compact 525", type: "RELATED" }],
    sources: ["Kröber O2 / O2 Vers. 4.0 instructions for use TD070108 (DE/EN), section 5 Technical data", "https://www.kroeber.de/", "Dutch user manual (fermeditech.nl/wp-content/uploads/2025/07/D.SPEC_.02.G-Krober-O2-Gebruiksaanwijzing_NL.pdf)"],
  }, {
    nl: {
      name: "Kröber O2 4.0",
      shortDescription: "Smalle, zeer stille zuurstofconcentrator, gemaakt in Duitsland, met een fijn instelbare flow van 0,1 tot 5 liter per minuut.",
      fullDescription: "<p>De Kröber O2 Version 4.0 is een stationaire zuurstofconcentrator van Kröber Medizintechnik uit Duitsland. Door de smalle bouw (20,3 cm breed) past het apparaat naast een bed of bank. De flow is traploos in te stellen van 0,1 tot 5 liter per minuut.</p><h3>Eigenschappen</h3><ul><li>Flow 0,1–5 l/min; zuurstofconcentratie minimaal 93% ± 3% tot 4 l/min en 90% ± 3% van 4 tot 5 l/min</li><li>Interne meting van de zuurstofconcentratie</li><li>Zeer stil: 31,1 dB(A) volgens MDS-Hi-testmethode 14-1, 37,7 dB(A) bij 3 l/min volgens ISO 80601-2-69</li><li>Opgenomen vermogen 295 VA</li><li>Alarmen voor oververhitting, stroomuitval, flow, zuurstof en systeem</li><li>Grofstoffilter achter op het apparaat, fijnfilter achter de serviceklep</li><li>Made in Germany</li></ul><p>Afmetingen (h × b × d) 53,5 × 20,3 × 52 cm, gewicht 17,4 kg, 230 V 50 Hz, geschikt tot 3000 m hoogte, beschermingsklasse IP21.</p>",
      keyFeatures: ["Flow 0,1–5 l/min", "Zeer stil: 31,1 dB(A) (MDS-Hi)", "Smal: 20,3 cm breed", "Interne zuurstofmeting", "17,4 kg", "Made in Germany"],
      intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Kröber O2 4.0",
      shortDescription: "Slim, very quiet oxygen concentrator made in Germany, with finely adjustable flow from 0.1 to 5 litres per minute.",
      fullDescription: "<p>The Kröber O2 Version 4.0 is a stationary oxygen concentrator by Kröber Medizintechnik, Germany. Its slim design (20.3 cm wide) fits next to a bed or sofa. The flow can be set from 0.1 to 5 litres per minute.</p><h3>Features</h3><ul><li>Flow 0.1–5 L/min; oxygen concentration at least 93% ± 3% up to 4 L/min and 90% ± 3% from 4 to 5 L/min</li><li>Internal oxygen concentration measurement</li><li>Very quiet: 31.1 dB(A) to MDS-Hi test method 14-1, 37.7 dB(A) at 3 L/min to ISO 80601-2-69</li><li>Power input 295 VA</li><li>Alarms for overheating, power failure, flow, oxygen and system</li><li>Coarse dust filter at the back, fine filter behind the service lid</li><li>Made in Germany</li></ul><p>Dimensions (h × w × d) 53.5 × 20.3 × 52 cm, weight 17.4 kg, 230 V 50 Hz, for use up to 3000 m altitude, protection class IP21.</p>",
      keyFeatures: ["Flow 0.1–5 L/min", "Very quiet: 31.1 dB(A) (MDS-Hi)", "Slim: 20.3 cm wide", "Internal oxygen measurement", "17.4 kg", "Made in Germany"],
      intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Drive DeVilbiss geeft 3 jaar garantie (Drive Medical Duitsland).", "Drive DeVilbiss gives a 3-year warranty (Drive Medical Germany).");
  add({
    key: "DeVilbiss Compact 525", manufacturer: "DeVilbiss", modelNumber: "525KS", sku: "FMT-DEV-525KS",
    specs: { weight: 16.3, dimensions: "62.2 × 34.2 × 30.4", continuous_flow_max: 5, oxygen_concentration: "93 ± 3", power_consumption: 312, noise_level: 40 },
    images: [
      `${DRIVE_DE}525KS/images/8609/image-thumb__8609__product-detail-slider-big/525ks_hauptbild@2x.jpg`,
      `${DRIVE_DE}525KS/images/9411/image-thumb__9411__product-detail-slider-big/525DS_165@2x.jpg`,
      `${DRIVE_DE}525KS/images/9024/image-thumb__9024__product-detail-slider-big/525ks_Lifestylebild_01@2x.jpg`,
      `${DRIVE_DE}525KS/images/9025/image-thumb__9025__product-detail-slider-big/525ks_Lifestylebild_02@2x.jpg`,
    ],
    documents: [
      { url: `${DRIVE_DE}525KS/pdf/Marketing/DDI_SellSheet_5LiterConcentrator_2018_EN_V2.pdf`, type: "DATASHEET", locale: "en", title: { nl: "Productblad Compact 525 (Engels)", en: "Compact 525 sell sheet" } },
      { url: `${DRIVE_DE}525KS/pdf/User%20Manual/SE-525KS-1%20Rev_D.pdf`, type: "MANUAL", locale: null, title: { nl: "Gebruiksaanwijzing Compact 525 (meertalig, met Nederlands)", en: "Compact 525 user manual (multilingual, incl. English)" } },
      { url: `${DRIVE_DE}525KS/pdf/DoC/525__EU_MDR_Declaration_of_Conformity.docx.pdf`, type: "CERTIFICATE", locale: "en", title: { nl: "EU-conformiteitsverklaring (MDR) Compact 525", en: "Compact 525 EU MDR declaration of conformity" } },
    ],
    related: [{ key: "DeVilbiss iFill", type: "COMPATIBLE" }, { key: "VisionAire 5", type: "RELATED" }, { key: "Philips Respironics EverFlo", type: "RELATED" }],
    sources: ["https://drivemedical.de/de/produkte/atemwegstherapie/sauerstofftherapie/productdetail/compact-525ks", "https://drivemedical.co.uk/respiratory/oxygen-therapy/5-litre-oxygen-concentrator", "Dutch user manual (fermeditech.nl/wp-content/uploads/2025/07/Devilbiss-Compact-525-handleiding.pdf)"],
  }, {
    nl: {
      name: "DeVilbiss Compact 525",
      shortDescription: "Betrouwbare 5-literzuurstofconcentrator van Drive DeVilbiss met OSD-zuurstofsensor en een extra zuurstofuitgang voor het iFill-vulstation.",
      fullDescription: "<p>De DeVilbiss Compact 525 (type 525KS) wordt gemaakt in de zuurstoffabriek van Drive DeVilbiss Healthcare in Pennsylvania (VS). De concentrator levert een continue flow van 0,5 tot 5 liter per minuut met een zuurstofconcentratie van 93% ± 3% bij alle flowinstellingen.</p><h3>Eigenschappen</h3><ul><li>Continue flow 0,5–5 l/min</li><li>OSD-sensor bewaakt continu de zuurstofconcentratie (onderhouds- en slijtagevrij)</li><li>Zicht- en hoorbare alarmen bij lage zuurstof, stroomuitval, drukverlies en benodigd onderhoud</li><li>Extra zuurstofuitgang aan de achterkant om het DeVilbiss iFill-vulstation aan te sluiten</li><li>Zuurstofuitgang met brandbeveiligingsadapter</li><li>Laag stroomverbruik: 290–312 W</li><li>Geluidsniveau 40 dB(A) (230 V, 50 Hz)</li></ul><p>Afmetingen 62,2 × 34,2 × 30,4 cm, gewicht 16,3 kg, uitgangsdruk 8–9 psi, 230 V 50 Hz.</p>",
      keyFeatures: ["Continue flow 0,5–5 l/min", "93% ± 3% zuurstof", "OSD-zuurstofsensor", "Uitgang voor iFill-vulstation", "40 dB(A)", "3 jaar garantie"],
      intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "DeVilbiss Compact 525",
      shortDescription: "Reliable 5-litre oxygen concentrator by Drive DeVilbiss with OSD oxygen sensor and an auxiliary oxygen port for the iFill filling station.",
      fullDescription: "<p>The DeVilbiss Compact 525 (type 525KS) is made at Drive DeVilbiss Healthcare's oxygen facility in Pennsylvania, USA. It delivers continuous flow from 0.5 to 5 litres per minute with 93% ± 3% oxygen concentration at all flow rates.</p><h3>Features</h3><ul><li>Continuous flow 0.5–5 L/min</li><li>OSD sensor continuously monitors oxygen concentration (maintenance- and wear-free)</li><li>Visual and audible alarms for low oxygen, power failure, pressure drops and service required</li><li>Auxiliary oxygen port at the back to connect the DeVilbiss iFill filling station</li><li>Oxygen outlet with fire protection adapter</li><li>Low power consumption: 290–312 W</li><li>Sound level 40 dB(A) (230 V, 50 Hz)</li></ul><p>Dimensions 62.2 × 34.2 × 30.4 cm, weight 16.3 kg, outlet pressure 8–9 psi, 230 V 50 Hz.</p>",
      keyFeatures: ["Continuous flow 0.5–5 L/min", "93% ± 3% oxygen", "OSD oxygen sensor", "Port for iFill filling station", "40 dB(A)", "3-year warranty"],
      intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Philips Respironics: geen filterwissel door de thuiszorgleverancier nodig gedurende twee jaar.", "Philips Respironics: no homecare provider filter change needed for two years.");
  add({
    key: "Philips Respironics EverFlo", manufacturer: "Philips Respironics", modelNumber: "EverFlo (230 V: 1020006–1020011)", sku: "FMT-PHI-EVERFLO",
    specs: { weight: 14.1, dimensions: "58 × 38 × 24", continuous_flow_max: 5, oxygen_concentration: "93 ± 3", power_consumption: 290, noise_level: 45 },
    images: ["https://images.philips.com/is/image/philipsconsumer/aa6d2fa525014242b356a77c015e3a6f?wid=1200"],
    documents: [],
    related: [{ key: "VisionAire 5", type: "RELATED" }, { key: "DeVilbiss Compact 525", type: "RELATED" }, { key: "Invacare Perfecto2 V", type: "RELATED" }],
    sources: ["https://www.philips.com.au/healthcare/product/HC0044000/everflo-home-oxygen-system/specifications", "Dutch user manual (fermeditech.nl/wp-content/uploads/2025/07/Philips-EverFlo-zuurstofconcentrator-handleiding.pdf), chapter 5"],
  }, {
    nl: {
      name: "Philips Respironics EverFlo",
      shortDescription: "Lichte, stille 5-literzuurstofconcentrator van Philips Respironics met 93% zuurstof van 0,5 tot 5 liter per minuut.",
      fullDescription: "<p>De Philips Respironics EverFlo is een stationaire zuurstofconcentrator voor thuisgebruik. Met 14,1 kg en een smalle bouw van 24 cm diep is het apparaat licht en makkelijk te plaatsen. Het levert een continue flow van 0,5 tot 5 liter per minuut met een zuurstofconcentratie van 93% ± 3%.</p><h3>Eigenschappen</h3><ul><li>Continue flow 0,5–5 l/min</li><li>Zuurstofconcentratie 93% ± 3% over het hele flowbereik</li><li>Geluidsniveau circa 45 dB</li><li>Stroomverbruik 290 W (230 V)</li><li>Leverbaar met zuurstofzuiverheidsindicator (OPI) met alarmen bij 82% en 70%</li><li>Eenvoudige bediening met één schakelaar en een flowmeter</li><li>Geen filterwissel door de thuiszorgleverancier nodig gedurende twee jaar</li></ul><p>Afmetingen 58 × 38 × 24 cm, gebruikstemperatuur 13–32 °C, geschikt tot 2286 m hoogte.</p>",
      keyFeatures: ["Continue flow 0,5–5 l/min", "93% ± 3% zuurstof", "14,1 kg", "290 W", "Optionele zuurstofindicator (OPI)", "Smal: 24 cm diep"],
      intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Philips Respironics EverFlo",
      shortDescription: "Lightweight, quiet 5-litre oxygen concentrator by Philips Respironics delivering 93% oxygen from 0.5 to 5 litres per minute.",
      fullDescription: "<p>The Philips Respironics EverFlo is a stationary oxygen concentrator for home use. At 14.1 kg and only 24 cm deep it is light and easy to place. It delivers continuous flow from 0.5 to 5 litres per minute at 93% ± 3% oxygen concentration.</p><h3>Features</h3><ul><li>Continuous flow 0.5–5 L/min</li><li>Oxygen concentration 93% ± 3% over the full flow range</li><li>Sound level about 45 dB</li><li>Power consumption 290 W (230 V)</li><li>Available with an oxygen purity indicator (OPI) with alarms at 82% and 70%</li><li>Simple operation with one switch and a flowmeter</li><li>No homecare provider filter change needed for two years</li></ul><p>Dimensions 58 × 38 × 24 cm, operating temperature 13–32 °C, for use up to 2286 m altitude.</p>",
      keyFeatures: ["Continuous flow 0.5–5 L/min", "93% ± 3% oxygen", "14.1 kg", "290 W", "Optional oxygen purity indicator (OPI)", "Slim: 24 cm deep"],
      intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("CAIRE geeft 3 jaar garantie op het apparaat (zie de garantieverklaring van CAIRE).", "CAIRE gives a 3-year warranty on the device (see the CAIRE warranty statement).");
  add({
    key: "AirSep Intensity 8 L / 10 L", manufacturer: "AirSep", modelNumber: "AS099-101 (10 L)", sku: "FMT-AIR-INTENSITY",
    specs: { weight: 26.3, dimensions: "69.9 × 41.9 × 36.8", continuous_flow_max: 10, oxygen_concentration: "92 (+3.5 / −3); 90 (max.)", power_consumption: 590, noise_level: 55 },
    images: [`${CAIRE_UP}NewLifeIntensity_10-rotating_product_art-1.png`, `${CAIRE_UP}NewLife_Intensity_dual_porch.png`],
    documents: [
      { url: "https://files.caireinc.com/CutSheets-Lit/ML-CONC0084.pdf", type: "DATASHEET", locale: "en", title: { nl: "Productblad NewLife Intensity 10 (Engels)", en: "NewLife Intensity 10 cut sheet" } },
      { url: "https://files.caireinc.com/Manuals/MN239-C4.pdf", type: "MANUAL", locale: null, title: { nl: "Gebruiksaanwijzing NewLife Intensity (meertalig, met Nederlands)", en: "NewLife Intensity user manual (multilingual, incl. English)" } },
    ],
    existingManualLocale: "en",
    related: [{ key: "Invacare Platinum 9", type: "RELATED" }, { key: "VisionAire 5", type: "RELATED" }],
    sources: ["https://www.caireinc.com/product/newlife-intensity/", "https://files.caireinc.com/CutSheets-Lit/ML-CONC0084.pdf"],
  }, {
    nl: {
      name: "AirSep Intensity 8 L / 10 L",
      shortDescription: "Hoge-flowzuurstofconcentrator van CAIRE (AirSep NewLife Intensity) met een flow tot 8 of 10 liter per minuut en een hoge uitgangsdruk van 20 psi.",
      fullDescription: "<p>De AirSep NewLife Intensity van CAIRE is een stationaire concentrator voor gebruikers die een hoge zuurstofflow nodig hebben. Er zijn twee uitvoeringen: de Intensity 8 (2–8 l/min) en de Intensity 10 (2–10 l/min). Dankzij een uitgangsdruk van 20 psi (138 kPa) werkt het apparaat ook met lange zuurstofslangen tot 61 m.</p><h3>Eigenschappen</h3><ul><li>Intensity 8: 2,0–8,0 l/min; Intensity 10: 2,0–10,0 l/min</li><li>Zuurstofconcentratie 92% (+3,5 / −3%), 90% (+5,5 / −3%) bij de hoogste flow</li><li>Uitgangsdruk 20 psig (138 kPa)</li><li>Dual-flowuitvoering (10 l/min) levert zuurstof aan twee gebruikers tegelijk</li><li>Stroomverbruik 410 W (8 l/min) of 590 W (10 l/min)</li><li>Geluidsniveau 52 dB(A) (8 l/min) of 55 dB(A) (10 l/min)</li><li>Modulair ontwerp en alarmen voor snelle storingsdiagnose</li></ul><p>Afmetingen 69,9 × 41,9 × 36,8 cm. Gewicht 24,5 kg (8 l/min) of 26,3 kg (10 l/min). Gebruik bij 5–40 °C.</p>",
      keyFeatures: ["Flow tot 8 of 10 l/min", "Uitgangsdruk 20 psi", "Slangen tot 61 m", "Dual-flowuitvoering voor twee gebruikers", "Modulair en servicevriendelijk", "3 jaar fabrieksgarantie"],
      intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "AirSep Intensity 8 L / 10 L",
      shortDescription: "High-flow oxygen concentrator by CAIRE (AirSep NewLife Intensity) with flow up to 8 or 10 litres per minute and a high outlet pressure of 20 psi.",
      fullDescription: "<p>The AirSep NewLife Intensity by CAIRE is a stationary concentrator for users who need high oxygen flow. There are two versions: the Intensity 8 (2–8 L/min) and the Intensity 10 (2–10 L/min). Its 20 psi (138 kPa) outlet pressure supports long oxygen tubing up to 61 m.</p><h3>Features</h3><ul><li>Intensity 8: 2.0–8.0 L/min; Intensity 10: 2.0–10.0 L/min</li><li>Oxygen concentration 92% (+3.5 / −3%), 90% (+5.5 / −3%) at the highest flow</li><li>Outlet pressure 20 psig (138 kPa)</li><li>Dual-flow version (10 L/min) supplies oxygen to two users at once</li><li>Power consumption 410 W (8 L/min) or 590 W (10 L/min)</li><li>Sound level 52 dB(A) (8 L/min) or 55 dB(A) (10 L/min)</li><li>Modular design and alarms for quick troubleshooting</li></ul><p>Dimensions 69.9 × 41.9 × 36.8 cm. Weight 24.5 kg (8 L/min) or 26.3 kg (10 L/min). Use at 5–40 °C.</p>",
      keyFeatures: ["Flow up to 8 or 10 L/min", "20 psi outlet pressure", "Tubing up to 61 m", "Dual-flow version for two users", "Modular and easy to service", "3-year manufacturer's warranty"],
      intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Inogen geeft fabrieksgarantie volgens de garantieverklaring van Inogen.", "Inogen gives a manufacturer's warranty under the Inogen warranty statement.");
  add({
    key: "Inogen At Home", manufacturer: "Inogen", modelNumber: "GS-100", sku: "FMT-INO-GS100",
    specs: { weight: 8.2, dimensions: "41.9 × 33.0 × 17.8", continuous_flow_max: 5, oxygen_concentration: "90 (+6 / −3)", power_consumption: 275 },
    images: [],
    documents: [],
    related: [{ key: "Inogen One G5", type: "RELATED" }, { key: "Philips Respironics EverFlo", type: "RELATED" }, { key: "VisionAire 5", type: "RELATED" }],
    sources: ["Inogen At Home user manual (model GS-100), chapter 9 Specifications", "Dutch user manual (fermeditech.nl/wp-content/uploads/2025/07/inogen-at-home-gebruiksaanwijzing.pdf)"],
  }, {
    nl: {
      name: "Inogen At Home",
      shortDescription: "Zeer lichte stationaire zuurstofconcentrator van Inogen (8,2 kg) met een continue flow van 1 tot 5 liter per minuut en een maximaal verbruik van 275 W.",
      fullDescription: "<p>De Inogen At Home (model GS-100) is een stationaire zuurstofconcentrator die met 8,2 kg veel lichter is dan de meeste 5-literapparaten. Het apparaat levert een continue flow in vijf standen van 1 tot 5 liter per minuut met een zuurstofconcentratie van 90% (+6 / −3%) bij alle standen.</p><h3>Eigenschappen</h3><ul><li>5 flowstanden: 1 tot 5 l/min</li><li>Zuurstofconcentratie 90% (+6 / −3%)</li><li>Maximaal 275 W (100–240 V, 50–60 Hz)</li><li>Opwarmtijd minder dan 5 minuten</li><li>Licht en compact: 41,9 × 33 × 17,8 cm</li><li>Hoorbare en zichtbare meldingen bij storingen</li></ul><p>Gebruik bij 5–40 °C en tot 2438 m hoogte. Classificatie IEC klasse II, type BF, IP20.</p>",
      keyFeatures: ["Slechts 8,2 kg", "Flow 1–5 l/min", "Maximaal 275 W", "Opwarmtijd minder dan 5 minuten", "100–240 V", "Compact formaat"],
      intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Inogen At Home",
      shortDescription: "Very light stationary oxygen concentrator by Inogen (8.2 kg) with continuous flow from 1 to 5 litres per minute and a maximum of 275 W.",
      fullDescription: "<p>The Inogen At Home (model GS-100) is a stationary oxygen concentrator that, at 8.2 kg, is much lighter than most 5-litre devices. It delivers continuous flow in five settings from 1 to 5 litres per minute with 90% (+6 / −3%) oxygen concentration at all settings.</p><h3>Features</h3><ul><li>5 flow settings: 1 to 5 L/min</li><li>Oxygen concentration 90% (+6 / −3%)</li><li>Maximum 275 W (100–240 V, 50–60 Hz)</li><li>Warm-up time less than 5 minutes</li><li>Light and compact: 41.9 × 33 × 17.8 cm</li><li>Audible and visual indicators for faults</li></ul><p>Use at 5–40 °C and up to 2438 m altitude. Classification IEC class II, type BF, IP20.</p>",
      keyFeatures: ["Only 8.2 kg", "Flow 1–5 L/min", "Maximum 275 W", "Warm-up under 5 minutes", "100–240 V", "Compact size"],
      intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Nidek Medical geeft fabrieksgarantie volgens de garantievoorwaarden van Nidek.", "Nidek Medical gives a manufacturer's warranty under Nidek's warranty terms.");
  add({
    key: "Nidek Nuvo Lite", manufacturer: "Nidek Medical", modelNumber: "925 (5 L) / 935 (3 L)", sku: "FMT-NID-NUVOLITE",
    specs: { weight: 14.5, dimensions: "58.5 × 36.0 × 23.0", continuous_flow_max: 5, oxygen_concentration: "90 (+5.5 / −3)", power_consumption: 300, noise_level: 48 },
    images: ["https://nidekmedical.com/wp-content/uploads/2025/01/2-Nuvo-Lite.png"],
    documents: [{ url: "https://nidekmedical.com/wp-content/uploads/2024/10/2010-8422-rev-c-nuvo-lite-family-postcard.pdf", type: "DATASHEET", locale: "en", title: { nl: "Productblad Nuvo Lite (Engels)", en: "Nuvo Lite family specification card" } }],
    related: [{ key: "AngelBiss FreeAir 5L", type: "RELATED" }, { key: "VisionAire 5", type: "RELATED" }],
    sources: ["https://nidekmedical.com/products/", "https://nidekmedical.com/wp-content/uploads/2024/10/2010-8422-rev-c-nuvo-lite-family-postcard.pdf"],
  }, {
    nl: {
      name: "Nidek Nuvo Lite",
      shortDescription: "Lichte stationaire zuurstofconcentrator van Nidek Medical, in een 3-liter- en een 5-literuitvoering voor 230 V.",
      fullDescription: "<p>De Nuvo Lite van Nidek Medical (VS) is een lichte stationaire zuurstofconcentrator. Voor 230 V zijn er twee uitvoeringen: model 935 met een flow van 0,125 tot 3 l/min en model 925 met een flow van 0,125 tot 5 l/min.</p><h3>Eigenschappen</h3><ul><li>Flow 0,125–3 l/min (model 935) of 0,125–5 l/min (model 925)</li><li>Zuurstofconcentratie 90% (+5,5 / −3%) bij 3 en 5 l/min</li><li>Gewicht 14,5 kg</li><li>Geluidsniveau onder 48 dB(A)</li><li>Stroomverbruik 180 W (model 935) of 300 W (model 925)</li><li>Uitgangsdruk 7,0 psi</li></ul><p>Afmetingen 36 × 23 × 58,5 cm (b × d × h).</p>",
      keyFeatures: ["3- of 5-literuitvoering", "Flow vanaf 0,125 l/min", "14,5 kg", "Onder 48 dB(A)", "180–300 W", "230 V, 50 Hz"],
      intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Nidek Nuvo Lite",
      shortDescription: "Lightweight stationary oxygen concentrator by Nidek Medical, in a 3-litre and a 5-litre version for 230 V.",
      fullDescription: "<p>The Nuvo Lite by Nidek Medical (USA) is a lightweight stationary oxygen concentrator. Two 230 V versions are available: model 935 with flow from 0.125 to 3 L/min and model 925 with flow from 0.125 to 5 L/min.</p><h3>Features</h3><ul><li>Flow 0.125–3 L/min (model 935) or 0.125–5 L/min (model 925)</li><li>Oxygen concentration 90% (+5.5 / −3%) at 3 and 5 L/min</li><li>Weight 14.5 kg</li><li>Sound level below 48 dB(A)</li><li>Power consumption 180 W (model 935) or 300 W (model 925)</li><li>Outlet pressure 7.0 psi</li></ul><p>Dimensions 36 × 23 × 58.5 cm (w × d × h).</p>",
      keyFeatures: ["3- or 5-litre version", "Flow from 0.125 L/min", "14.5 kg", "Below 48 dB(A)", "180–300 W", "230 V, 50 Hz"],
      intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: W.en,
    },
  });
}

add({
  key: "AngelBiss FreeAir 5L", manufacturer: "AngelBiss", modelNumber: null, sku: "FMT-ANG-FREEAIR5",
  specs: { continuous_flow_max: 5 },
  images: [], documents: [],
  related: [{ key: "Nidek Nuvo Lite", type: "RELATED" }],
  sources: ["No manufacturer specification could be retrieved (angelbiss.com did not respond on 2026-12-06); only the 5 L/min class from the product name is used."],
}, {
  nl: {
    name: "AngelBiss FreeAir 5L",
    shortDescription: "Stationaire 5-literzuurstofconcentrator van AngelBiss. Fermeditech verzorgt onderhoud en reparatie van dit apparaat.",
    fullDescription: "<p>De AngelBiss FreeAir 5L is een stationaire zuurstofconcentrator met een continue flow tot 5 liter per minuut. Fermeditech onderhoudt en repareert dit apparaat. Neem contact met ons op voor onderdelen, onderhoud of de technische gegevens van uw uitvoering.</p>",
    keyFeatures: ["Continue flow tot 5 l/min", "Onderhoud en reparatie door Fermeditech"],
    intendedUse: USE_STATIONARY.nl, safetyInfo: SAFETY.nl, warrantyInfo: WARRANTY_FMT.nl,
  },
  en: {
    name: "AngelBiss FreeAir 5L",
    shortDescription: "Stationary 5-litre oxygen concentrator by AngelBiss. Fermeditech services and repairs this device.",
    fullDescription: "<p>The AngelBiss FreeAir 5L is a stationary oxygen concentrator with continuous flow up to 5 litres per minute. Fermeditech services and repairs this device. Contact us for parts, maintenance or the technical data of your version.</p>",
    keyFeatures: ["Continuous flow up to 5 L/min", "Maintenance and repair by Fermeditech"],
    intendedUse: USE_STATIONARY.en, safetyInfo: SAFETY.en, warrantyInfo: WARRANTY_FMT.en,
  },
});

// ---------- Portable concentrators

const INOGEN_FAMILY = (k: string) => ["Inogen One G5", "Inogen One G3", "Inogen One G2"].filter((x) => x !== k).map((key) => ({ key, type: "RELATED" as const }));

{
  const W = w("Inogen: 3 jaar of levenslange beperkte garantie, afhankelijk van het pakket (zie de beperkte garantieverklaring van Inogen One).", "Inogen: 3-year or lifetime limited warranty, depending on the package (see the Inogen One Limited Warranty Statement).");
  add({
    key: "Inogen One G5", manufacturer: "Inogen", modelNumber: "IS-500", sku: "FMT-INO-IS500",
    specs: { weight: 2.2, dimensions: "20.7 × 8.3 × 18.3", pulse_settings: "1–6 (≤ 1260 ml/min)", battery_runtime: "≤ 6.5 h (1×) · ≤ 13 h (2×)", noise_level: 38, faa_approved: true },
    images: ["https://d1io3yog0oux5.cloudfront.net/_9f54f7c43ab69ba0c19a17c5ab025eec/inogenproviders/db/345/1640/image.jpg"],
    documents: [
      { url: "https://cdn.inogen.com/wp-content/uploads/2024/09/Inogen-One-G5-Spec-Sheet.pdf", type: "DATASHEET", locale: "en", title: { nl: "Productblad Inogen One G5 (Engels)", en: "Inogen One G5 spec sheet" } },
      { url: "https://d1io3yog0oux5.cloudfront.net/inogenproviders/files/381206/96-08649-21-02_C_Inogen_One_G5_IFU-English_Dutch_French_German_March_2022.pdf", type: "MANUAL", locale: null, title: { nl: "Gebruiksaanwijzing Inogen One G5 (Engels, Nederlands, Frans, Duits)", en: "Inogen One G5 instructions for use (English, Dutch, French, German)" } },
    ],
    related: [...INOGEN_FAMILY("Inogen One G5"), { key: "Inogen At Home", type: "RELATED" }],
    sources: ["https://cdn.inogen.com/wp-content/uploads/2024/09/Inogen-One-G5-Spec-Sheet.pdf", "https://provider.inogen.com/en/products/inogen-one-g5-system"],
  }, {
    nl: {
      name: "Inogen One G5",
      shortDescription: "Lichte draagbare zuurstofconcentrator van Inogen (2,2 kg) met zes pulse-standen, tot 13 uur accuduur en geschikt voor gebruik aan boord van vliegtuigen.",
      fullDescription: "<p>De Inogen One G5 (IS-500) is een draagbare zuurstofconcentrator voor thuis en onderweg, ontworpen voor gebruik 24 uur per dag. Het apparaat weegt 2,2 kg met enkele accu en levert zuurstof via pulse-dosering in zes standen, tot 1260 ml zuurstof per minuut.</p><h3>Eigenschappen</h3><ul><li>Pulse-dosering met 6 standen (1–6), Intelligent Pulse Oxygen Delivery</li><li>Accuduur tot 6,5 uur (enkele accu) of tot 13 uur (dubbele accu), bij stand 1</li><li>Opladen in maximaal 3 uur (enkele accu) of 6 uur (dubbele accu) via netstroom of auto</li><li>Geluidsniveau 38 dB(A) bij stand 2</li><li>Duidelijk lcd-scherm, eenvoudige bediening en de Inogen Connect-app</li><li>Voldoet aan de FAA-criteria voor gebruik aan boord van vliegtuigen</li><li>Netvoeding 100–240 V (wereldwijd te gebruiken) en autokabel</li></ul><p>Afmetingen 18,3 × 8,3 × 20,7 cm (l × b × h, met enkele accu). Gewicht 2,2 kg met enkele accu, 2,6 kg met dubbele accu.</p>",
      keyFeatures: ["2,2 kg met accu", "6 pulse-standen, tot 1260 ml/min", "Tot 13 uur accuduur", "38 dB(A)", "Inogen Connect-app", "FAA-geschikt voor vliegreizen"],
      intendedUse: USE_PORTABLE.nl, safetyInfo: SAFETY_PORTABLE.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Inogen One G5",
      shortDescription: "Lightweight portable oxygen concentrator by Inogen (2.2 kg) with six pulse settings, up to 13 hours of battery time and suitable for use on board aircraft.",
      fullDescription: "<p>The Inogen One G5 (IS-500) is a portable oxygen concentrator for home and away, designed for 24-hour use. It weighs 2.2 kg with a single battery and delivers oxygen by pulse dose in six settings, up to 1260 ml of oxygen per minute.</p><h3>Features</h3><ul><li>Pulse dose with 6 settings (1–6), Intelligent Pulse Oxygen Delivery</li><li>Battery time up to 6.5 hours (single battery) or up to 13 hours (double battery), at setting 1</li><li>Recharges in up to 3 hours (single) or 6 hours (double) on AC or DC power</li><li>Sound level 38 dB(A) at setting 2</li><li>Easy-to-read LCD display, simple controls and the Inogen Connect app</li><li>Meets FAA acceptance criteria for use on board aircraft</li><li>AC power supply 100–240 V (worldwide use) and car power cable</li></ul><p>Dimensions 18.3 × 8.3 × 20.7 cm (l × w × h, with single battery). Weight 2.2 kg with single battery, 2.6 kg with double battery.</p>",
      keyFeatures: ["2.2 kg with battery", "6 pulse settings, up to 1260 ml/min", "Up to 13 hours battery time", "38 dB(A)", "Inogen Connect app", "FAA compliant for air travel"],
      intendedUse: USE_PORTABLE.en, safetyInfo: SAFETY_PORTABLE.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Inogen: 3 jaar standaardgarantie (zie de beperkte garantieverklaring van Inogen One).", "Inogen: 3-year standard warranty (see the Inogen One Limited Warranty Statement).");
  const brochure = { url: "https://www.inogen.com/pdf/MKT-0302EHMEBrochure.pdf", type: "BROCHURE" as const, locale: "en", title: { nl: "Brochure Inogen One G2 en G3 (Engels)", en: "Inogen One G2 and G3 brochure" } };
  add({
    key: "Inogen One G3", manufacturer: "Inogen", modelNumber: "IO-300", sku: "FMT-INO-IO300",
    specs: { weight: 2.2, dimensions: "21.0 × 7.6 × 22.2", pulse_settings: "1–5", oxygen_concentration: "90 (−3 / +6)", battery_runtime: "≤ 4.5 h (1×) · ≤ 9 h (2×)", noise_level: 39, faa_approved: true },
    images: [],
    documents: [{ url: "https://www.inogen.com/pdf/G3_USER_MANUAL_eng.pdf", type: "MANUAL", locale: "en", title: { nl: "Gebruiksaanwijzing Inogen One G3 (Engels)", en: "Inogen One G3 user manual" } }, brochure],
    related: INOGEN_FAMILY("Inogen One G3"),
    sources: ["https://www.inogen.com/pdf/MKT-0302EHMEBrochure.pdf", "https://www.inogen.com/pdf/G3_USER_MANUAL_eng.pdf", "Dutch user manual (fermeditech.nl/wp-content/uploads/2025/07/G3-User-Manual-Yellow-LED-DU-web.pdf), chapter 8"],
  }, {
    nl: {
      name: "Inogen One G3",
      shortDescription: "Draagbare zuurstofconcentrator van Inogen (2,2 kg) met vijf pulse-standen en tot 9 uur accuduur met een dubbele accu.",
      fullDescription: "<p>De Inogen One G3 (IO-300) is een draagbare zuurstofconcentrator voor gebruik thuis, onderweg en op reis, 24 uur per dag. Met enkele accu weegt het apparaat 2,19 kg. Zuurstof wordt geleverd via pulse-dosering in vijf standen.</p><h3>Eigenschappen</h3><ul><li>Pulse-dosering met 5 standen (1–5)</li><li>Zuurstofconcentratie 90% (−3 / +6%) bij alle standen</li><li>Accuduur tot 4,5 uur (enkele accu) of tot 9 uur (dubbele accu)</li><li>Opladen in 2–4 uur (enkele accu) of 4–8 uur (dubbele accu)</li><li>Geluidsniveau 39 dB(A) bij stand 2</li><li>Netvoeding 100–240 V en autokabel</li><li>Toegelaten door de FAA aan boord van vliegtuigen</li></ul><p>Afmetingen 22,2 × 7,6 × 21 cm (l × b × h, met enkele accu). Gebruik bij 5–40 °C en tot 3048 m hoogte.</p>",
      keyFeatures: ["2,2 kg met accu", "5 pulse-standen", "Tot 9 uur accuduur", "39 dB(A)", "100–240 V en auto", "FAA-toegelaten"],
      intendedUse: USE_PORTABLE.nl, safetyInfo: SAFETY_PORTABLE.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Inogen One G3",
      shortDescription: "Portable oxygen concentrator by Inogen (2.2 kg) with five pulse settings and up to 9 hours of battery time with a double battery.",
      fullDescription: "<p>The Inogen One G3 (IO-300) is a portable oxygen concentrator for use at home, on the move and when travelling, 24 hours a day. With a single battery it weighs 2.19 kg. Oxygen is delivered by pulse dose in five settings.</p><h3>Features</h3><ul><li>Pulse dose with 5 settings (1–5)</li><li>Oxygen concentration 90% (−3 / +6%) at all settings</li><li>Battery time up to 4.5 hours (single battery) or up to 9 hours (double battery)</li><li>Recharges in 2–4 hours (single) or 4–8 hours (double)</li><li>Sound level 39 dB(A) at setting 2</li><li>AC power supply 100–240 V and car power cable</li><li>Allowed by the FAA on board aircraft</li></ul><p>Dimensions 22.2 × 7.6 × 21 cm (l × w × h, with single battery). Use at 5–40 °C and up to 3048 m altitude.</p>",
      keyFeatures: ["2.2 kg with battery", "5 pulse settings", "Up to 9 hours battery time", "39 dB(A)", "100–240 V and car", "FAA approved"],
      intendedUse: USE_PORTABLE.en, safetyInfo: SAFETY_PORTABLE.en, warrantyInfo: W.en,
    },
  });
  add({
    key: "Inogen One G2", manufacturer: "Inogen", modelNumber: "IO-200", sku: "FMT-INO-IO200",
    specs: { weight: 3.2, dimensions: "24.2 × 9.9 × 27.2", pulse_settings: "1–6", oxygen_concentration: "90 (−3 / +6)", battery_runtime: "≤ 5 h (1×) · ≤ 10 h (2×)", noise_level: 38, faa_approved: true },
    images: [],
    documents: [brochure],
    related: INOGEN_FAMILY("Inogen One G2"),
    sources: ["https://www.inogen.com/pdf/MKT-0302EHMEBrochure.pdf", "https://www.inogen.com/pdf/Inogen_One_G2_Technical_Manual.pdf (not published: marked confidential)", "Dutch user manual (fermeditech.nl/wp-content/uploads/2025/07/inogen-one-g2-gebruiksaanwijzing-nederlands.pdf)"],
  }, {
    nl: {
      name: "Inogen One G2",
      shortDescription: "Draagbare zuurstofconcentrator van Inogen met zes pulse-standen en tot 10 uur accuduur met een dubbele accu.",
      fullDescription: "<p>De Inogen One G2 (IO-200) is een draagbare zuurstofconcentrator voor stationair, mobiel en reisgebruik. Met de 12-cellige accu weegt het apparaat 3,18 kg. Zuurstof wordt geleverd via pulse-dosering in zes standen.</p><h3>Eigenschappen</h3><ul><li>Pulse-dosering met 6 standen (1–6)</li><li>Zuurstofconcentratie 90% (−3 / +6%) bij alle standen</li><li>Accuduur tot 5 uur (enkele accu) of tot 10 uur (dubbele accu)</li><li>Opladen in circa 4 uur (enkele accu) of 8 uur (dubbele accu)</li><li>Geluidsniveau minder dan 38 dB(A) bij stand 2</li><li>Netvoeding 100–240 V en gelijkstroomkabel voor auto</li><li>Toegelaten door de FAA aan boord van vliegtuigen</li></ul><p>Afmetingen 27,2 × 9,9 × 24,2 cm (l × b × h, met 12-cellige accu).</p>",
      keyFeatures: ["3,2 kg met accu", "6 pulse-standen", "Tot 10 uur accuduur", "Minder dan 38 dB(A)", "100–240 V en auto", "FAA-toegelaten"],
      intendedUse: USE_PORTABLE.nl, safetyInfo: SAFETY_PORTABLE.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Inogen One G2",
      shortDescription: "Portable oxygen concentrator by Inogen with six pulse settings and up to 10 hours of battery time with a double battery.",
      fullDescription: "<p>The Inogen One G2 (IO-200) is a portable oxygen concentrator for stationary, portable and travel use. With the 12-cell battery it weighs 3.18 kg. Oxygen is delivered by pulse dose in six settings.</p><h3>Features</h3><ul><li>Pulse dose with 6 settings (1–6)</li><li>Oxygen concentration 90% (−3 / +6%) at all settings</li><li>Battery time up to 5 hours (single battery) or up to 10 hours (double battery)</li><li>Recharges in about 4 hours (single) or 8 hours (double)</li><li>Sound level less than 38 dB(A) at setting 2</li><li>AC power supply 100–240 V and DC cable for the car</li><li>Allowed by the FAA on board aircraft</li></ul><p>Dimensions 27.2 × 9.9 × 24.2 cm (l × w × h, with 12-cell battery).</p>",
      keyFeatures: ["3.2 kg with battery", "6 pulse settings", "Up to 10 hours battery time", "Less than 38 dB(A)", "100–240 V and car", "FAA approved"],
      intendedUse: USE_PORTABLE.en, safetyInfo: SAFETY_PORTABLE.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("GCE geeft 3 jaar garantie op de Zen-O; op de zeefbedden in het apparaat 2 jaar (zie het garantiebeleid van GCE).", "GCE gives a 3-year warranty on the Zen-O; the sieve bed assembly is covered for 2 years (see the GCE limited warranty policy).");
  const G = "https://www.gcegroup.com/files/POC_campaign/";
  add({
    key: "GCE Zen-O", manufacturer: "GCE Healthcare", modelNumber: "RS-00500", sku: "FMT-GCE-RS00500",
    specs: { weight: 4.3, dimensions: "31.3 × 21.2 × 16.8", continuous_flow_max: 2, pulse_settings: "1.0–6.0", oxygen_concentration: "87–96", battery_runtime: "≈ 4.5 h (1×) · ≈ 9 h (2×)", noise_level: 38 },
    images: [`${G}Zeno_concentrator_POC.jpg`, `${G}Zeno_front__1211.jpg`, `${G}Zeno_3368.jpg`, `${G}Zeno_9810.jpg`, `${G}Zeno_0542.jpg`],
    documents: [],
    related: [{ key: "SeQual Eclipse 5", type: "RELATED" }, { key: "Invacare SOLO2", type: "RELATED" }, { key: "Inogen One G5", type: "RELATED" }],
    sources: ["GCE Zen-O spec sheet DL-00477 edition 1/2025 (copy at https://au.healthcare.airliquide.com/sites/alh_au/files/2026-03/gce-zen-o_spec_sheet.pdf)", "https://www.gcegroup.com/en/zen-o-technical-information"],
  }, {
    nl: {
      name: "GCE Zen-O",
      shortDescription: "Draagbare zuurstofconcentrator van GCE met pulse- én continue flow, Rate Responsive Therapy en ruimte voor twee accu's.",
      fullDescription: "<p>De GCE Zen-O is een draagbare zuurstofconcentrator die zowel pulse-dosering als continue flow levert. U kunt tussen de twee standen wisselen. Met Rate Responsive Therapy (RRT) verhoogt het apparaat automatisch de hoeveelheid zuurstof als de ademfrequentie stijgt, tot 2 liter zuurstof per minuut.</p><h3>Eigenschappen</h3><ul><li>Pulse-stand 1,0–6,0 en continue flow 0,5–2,0 l/min, instelbaar per 0,5</li><li>Zuurstofconcentratie 87–96% bij alle standen</li><li>Eco-stand voor langere accuduur; automatische stand geeft 18 pulsen per minuut als er 60 seconden geen ademhaling wordt gedetecteerd</li><li>Plaats voor twee 8-cellige accu's: tot circa 9 uur bij pulse-stand 2 (18 ademhalingen per minuut)</li><li>Geluidsniveau 38 dB(A) bij pulse-stand 2</li><li>Alarmen: lage zuurstofconcentratie, geen ademhaling gedetecteerd, lege accu en service nodig</li><li>Zeefbedden kunnen door de leverancier worden vervangen zonder het apparaat op te sturen</li><li>Geleverd met draagtas, trolley, accu en net- en autovoeding</li></ul><p>Afmetingen 21,2 × 16,8 × 31,3 cm (b × d × h). Gewicht 4,3 kg met één 8-cellige accu. Geschikt tot 4000 m hoogte.</p>",
      keyFeatures: ["Pulse én continue flow (tot 2 l/min)", "Rate Responsive Therapy", "Tot 9 uur met twee accu's", "38 dB(A)", "Trolley en draagtas inbegrepen", "3 jaar garantie"],
      intendedUse: USE_PORTABLE.nl, safetyInfo: SAFETY_PORTABLE.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "GCE Zen-O",
      shortDescription: "Portable oxygen concentrator by GCE with both pulse and continuous flow, Rate Responsive Therapy and room for two batteries.",
      fullDescription: "<p>The GCE Zen-O is a portable oxygen concentrator that offers both pulse dose and continuous flow; you can switch between the two. With Rate Responsive Therapy (RRT) it automatically increases the oxygen delivered when the breathing rate rises, up to 2 litres of oxygen per minute.</p><h3>Features</h3><ul><li>Pulse settings 1.0–6.0 and continuous flow 0.5–2.0 L/min, adjustable in steps of 0.5</li><li>Oxygen concentration 87–96% at all settings</li><li>Eco mode for longer battery time; auto mode delivers 18 pulses per minute if no breath is detected for 60 seconds</li><li>Holds two 8-cell batteries: up to about 9 hours at pulse setting 2 (18 breaths per minute)</li><li>Sound level 38 dB(A) at pulse setting 2</li><li>Alarms: low oxygen purity, no breath detected, low battery and service required</li><li>Sieve beds can be replaced by the provider without returning the device</li><li>Supplied with carry bag, pull cart, battery and AC/DC power supplies</li></ul><p>Dimensions 21.2 × 16.8 × 31.3 cm (w × d × h). Weight 4.3 kg with one 8-cell battery. For use up to 4000 m altitude.</p>",
      keyFeatures: ["Pulse and continuous flow (up to 2 L/min)", "Rate Responsive Therapy", "Up to 9 hours with two batteries", "38 dB(A)", "Cart and carry bag included", "3-year warranty"],
      intendedUse: USE_PORTABLE.en, safetyInfo: SAFETY_PORTABLE.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("CAIRE geeft 3 jaar garantie, inclusief zeefbedden, en 1 jaar op accu en voedingen (zie de garantieverklaring van CAIRE).", "CAIRE gives a 3-year warranty including sieve beds, and 1 year on battery and power supplies (see the CAIRE warranty statement).");
  add({
    key: "SeQual Eclipse 5", manufacturer: "SeQual", modelNumber: null, sku: "FMT-SEQ-ECLIPSE5",
    specs: { weight: 8.3, dimensions: "49.0 × 31.2 × 18.0", continuous_flow_max: 3, pulse_settings: "1–9 (≤ 192 ml)", battery_runtime: "≤ 5.4 h", noise_level: 40, faa_approved: true },
    images: [`${CAIRE_UP}Caire-Eclipse-5-Provider-01.jpg`, `${CAIRE_UP}Caire-Eclipse-5-Provider-02.jpg`, `${CAIRE_UP}Caire-Eclipse-5-Provider-03.jpg`, `${CAIRE_UP}Caire-Eclipse-5-Provider-04.jpg`, `${CAIRE_UP}Eclipse_5_fishing_rotator.png`],
    documents: [
      { url: "https://files.caireinc.com/CutSheets-Lit/ML-CONC0148.pdf", type: "DATASHEET", locale: "en", title: { nl: "Productblad Eclipse 5 (Engels)", en: "Eclipse 5 cut sheet" } },
    ],
    related: [{ key: "GCE Zen-O", type: "RELATED" }, { key: "Invacare SOLO2", type: "RELATED" }, { key: "AirSep Focus", type: "RELATED" }],
    sources: ["https://files.caireinc.com/CutSheets-Lit/ML-CONC0148.pdf", "https://www.caireinc.com/product/eclipse-5/", "Dutch user manual (fermeditech.nl/wp-content/uploads/2025/07/Airsep-Sequal-eclipse-5-handleiding.pdf): FAA approval"],
  }, {
    nl: {
      name: "SeQual Eclipse 5",
      shortDescription: "Verrijdbare zuurstofconcentrator van CAIRE (SeQual) met continue flow tot 3 l/min én pulse-dosering in negen standen.",
      fullDescription: "<p>De SeQual Eclipse 5 van CAIRE is een verrijdbare (transportabele) zuurstofconcentrator met een zeer breed bereik: continue flow in 6 standen tot 3 liter per minuut en pulse-dosering in 9 standen tot een bolus van 192 ml. Zo is één apparaat geschikt voor gebruik thuis, 's nachts en onderweg.</p><h3>Eigenschappen</h3><ul><li>Continue flow tot 3 l/min (6 standen) en pulse-dosering tot 192 ml (9 standen)</li><li>Tot 95% zuurstof dankzij VPSA-technologie</li><li>Klinische functies: autoSAT, instelbare stijgtijd, UltraSense en myCAIRE</li><li>Accuduur tot 5,4 uur (pulse) of 4,4 uur (continu); alle standen beschikbaar op net- en autovoeding</li><li>Instelbare triggergevoeligheid (−0,135 tot −0,37 cm H₂O)</li><li>Geluidsniveau 40 dB(A) bij pulse-stand 3</li><li>Trolley met telescoopgreep; FAA-goedgekeurd voor gebruik aan boord</li></ul><p>Afmetingen 49,0 × 31,2 × 18,0 cm. Gewicht 6,8 kg zonder en 8,3 kg met accu.</p>",
      keyFeatures: ["Continue flow tot 3 l/min", "9 pulse-standen tot 192 ml", "autoSAT en UltraSense", "Tot 5,4 uur accuduur", "Trolley inbegrepen", "FAA-goedgekeurd"],
      intendedUse: USE_PORTABLE.nl, safetyInfo: SAFETY_PORTABLE.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "SeQual Eclipse 5",
      shortDescription: "Transportable oxygen concentrator by CAIRE (SeQual) with continuous flow up to 3 L/min and pulse dose in nine settings.",
      fullDescription: "<p>The SeQual Eclipse 5 by CAIRE is a transportable oxygen concentrator with a very wide range: continuous flow in 6 settings up to 3 litres per minute and pulse dose in 9 settings up to a 192 ml bolus. One device covers use at home, at night and on the move.</p><h3>Features</h3><ul><li>Continuous flow up to 3 L/min (6 settings) and pulse dose up to 192 ml (9 settings)</li><li>Up to 95% oxygen with VPSA technology</li><li>Clinical features: autoSAT, adjustable rise time, UltraSense and myCAIRE</li><li>Battery time up to 5.4 hours (pulse) or 4.4 hours (continuous); all settings available on AC and DC power</li><li>Adjustable trigger sensitivity (−0.135 to −0.37 cm H₂O)</li><li>Sound level 40 dB(A) at pulse setting 3</li><li>Cart with telescoping handle; FAA approved for use on board</li></ul><p>Dimensions 49.0 × 31.2 × 18.0 cm. Weight 6.8 kg without and 8.3 kg with battery.</p>",
      keyFeatures: ["Continuous flow up to 3 L/min", "9 pulse settings up to 192 ml", "autoSAT and UltraSense", "Up to 5.4 hours battery time", "Cart included", "FAA approved"],
      intendedUse: USE_PORTABLE.en, safetyInfo: SAFETY_PORTABLE.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Drive DeVilbiss geeft fabrieksgarantie volgens de garantievoorwaarden van Drive DeVilbiss.", "Drive DeVilbiss gives a manufacturer's warranty under Drive DeVilbiss's warranty terms.");
  const I = `${DRIVE_DE}iGo2/images/`;
  add({
    key: "Drive DeVilbiss iGo2", manufacturer: "DeVilbiss", modelNumber: "125K", sku: "FMT-DEV-125K",
    specs: { weight: 2.2, dimensions: "21.3 × 8.9 × 21.8", pulse_settings: "1–5 (≤ 1014 ml/min)", oxygen_concentration: "90 (+4 / −3)", battery_runtime: "≥ 3.5 h", noise_level: 37, faa_approved: true },
    images: [
      `${I}3100/image-thumb__3100__product-detail-slider-big/125K_igo2_Hauptbild@2x.jpg`,
      `${I}3099/image-thumb__3099__product-detail-slider-big/125K_igo2_Detailbild_01@2x.jpg`,
      `${I}3098/image-thumb__3098__product-detail-slider-big/125K_igo2_Detailbild_02@2x.jpg`,
      `${I}9043/image-thumb__9043__product-detail-slider-big/125K_iGo2_Tasche@2x.jpg`,
      `${I}9027/image-thumb__9027__product-detail-slider-big/igo2_Anwendungsbild_01@2x.jpg`,
    ],
    documents: [
      { url: "https://plytix-files.com/api/v1.1/file/public_files/pim/assets/e7/dd/b8/5a/5ab8dde7e9e378046c532e91/texts/7b/41/6f/5e/5e6f417b96642e97f900dffa/iGo2%20Leaflet.pdf", type: "BROCHURE", locale: "en", title: { nl: "Folder iGo2 (Engels)", en: "iGo2 leaflet" } },
      { url: "https://plytix-files.com/api/v1.1/file/public_files/pim/assets/e7/dd/b8/5a/5ab8dde7e9e378046c532e91/texts/5b/3b/9a/60/609a3b5b9d00d85d370f019d/iGo2%20User%20Manual%20SE-125K-1-Rev-E.pdf", type: "MANUAL", locale: "en", title: { nl: "Gebruiksaanwijzing iGo2 (Engels)", en: "iGo2 user manual" } },
      { url: `${DRIVE_DE}iGo2/pdf/DoC/125_EU_MDR_Declaration_of_Conformity.docx.pdf`, type: "CERTIFICATE", locale: "en", title: { nl: "EU-conformiteitsverklaring (MDR) iGo2", en: "iGo2 EU MDR declaration of conformity" } },
    ],
    related: [{ key: "DeVilbiss iGo", type: "VARIANT" }, { key: "Inogen One G5", type: "RELATED" }, { key: "GCE Zen-O", type: "RELATED" }],
    sources: ["https://drivemedical.co.uk/respiratory/oxygen-therapy/igo2", "https://drivemedical.de/de/produkte/atemwegstherapie/sauerstofftherapie/productdetail/igo2-k-bt"],
  }, {
    nl: {
      name: "DeVilbiss iGo2",
      shortDescription: "Lichte draagbare zuurstofconcentrator van Drive DeVilbiss (2,2 kg) met SmartDose-technologie die de dosis aanpast aan uw ademfrequentie.",
      fullDescription: "<p>De DeVilbiss iGo2 (125K) is een draagbare zuurstofconcentrator van Drive DeVilbiss Healthcare. Met de gepatenteerde SmartDose-technologie past het apparaat de zuurstofproductie en -afgifte direct aan de ademfrequentie aan: bij een snellere ademhaling wordt meer zuurstof geleverd.</p><h3>Eigenschappen</h3><ul><li>2,2 kg inclusief accu, draagtas en schouderband</li><li>Twee standen: SmartDose en PulseDose, elk met 5 instellingen; maximale zuurstofproductie 1014 ml/min</li><li>Zuurstofconcentratie 90% (+4 / −3%)</li><li>Zeer gevoelige trigger</li><li>Accu, lcd-scherm en bediening aan de bovenkant, ook bereikbaar in de draagtas</li><li>Accuduur minimaal 3,5 uur bij stand 2; ruimte in de tas voor twee extra accu's</li><li>Geluidsniveau 37 dB(A) bij stand 2</li><li>Geen filters te vervangen</li><li>Geluidsmeldingen bij lege accu, lage zuurstof, geen ademhaling (PulseDose), hoge temperatuur en storing</li><li>FAA-goedgekeurd voor gebruik aan boord</li></ul><p>Geleverd met accu, draagtas, netvoeding, autoadapter en netsnoer. Afmetingen 21,3 × 8,9 × 21,8 cm (h × b × d).</p>",
      keyFeatures: ["2,2 kg met accu en tas", "SmartDose en PulseDose", "37 dB(A)", "Minimaal 3,5 uur accuduur", "Geen filters te vervangen", "FAA-goedgekeurd"],
      intendedUse: USE_PORTABLE.nl, safetyInfo: SAFETY_PORTABLE.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "DeVilbiss iGo2",
      shortDescription: "Lightweight portable oxygen concentrator by Drive DeVilbiss (2.2 kg) with SmartDose technology that adjusts the dose to your breathing rate.",
      fullDescription: "<p>The DeVilbiss iGo2 (125K) is a portable oxygen concentrator by Drive DeVilbiss Healthcare. Its patented SmartDose technology adjusts oxygen production and delivery to the breathing rate in real time: when you breathe faster, more oxygen is delivered.</p><h3>Features</h3><ul><li>2.2 kg including battery, carry case and strap</li><li>Two modes: SmartDose and PulseDose, each with 5 settings; maximum oxygen production 1014 ml/min</li><li>Oxygen concentration 90% (+4 / −3%)</li><li>Very sensitive trigger</li><li>Battery, LCD screen and controls on top, accessible in the carry case</li><li>Battery time at least 3.5 hours at setting 2; room in the case for two extra batteries</li><li>Sound level 37 dB(A) at setting 2</li><li>No filters to replace</li><li>Audible alerts for low battery, low oxygen output, no breath detected (PulseDose), high temperature and malfunction</li><li>FAA compliant for use on board</li></ul><p>Supplied with battery, carry case, power supply, car adapter and power cord. Dimensions 21.3 × 8.9 × 21.8 cm (h × w × d).</p>",
      keyFeatures: ["2.2 kg with battery and case", "SmartDose and PulseDose", "37 dB(A)", "At least 3.5 hours battery time", "No filters to replace", "FAA compliant"],
      intendedUse: USE_PORTABLE.en, safetyInfo: SAFETY_PORTABLE.en, warrantyInfo: W.en,
    },
  });
}

add({
  key: "DeVilbiss iGo", manufacturer: "DeVilbiss", modelNumber: null, sku: "FMT-DEV-IGO",
  specs: {},
  images: [], documents: [],
  related: [{ key: "Drive DeVilbiss iGo2", type: "VARIANT" }],
  sources: ["The iGo is no longer offered by Drive DeVilbiss; no current manufacturer specification is published, so no figures are given."],
}, {
  nl: {
    name: "DeVilbiss iGo",
    shortDescription: "Draagbare zuurstofconcentrator van DeVilbiss, voorganger van de iGo2. Fermeditech verzorgt onderhoud en reparatie.",
    fullDescription: "<p>De DeVilbiss iGo is de voorganger van de DeVilbiss iGo2. De fabrikant levert dit model niet meer. Fermeditech onderhoudt en repareert bestaande apparaten. Neem contact met ons op voor onderdelen, onderhoud of een advies over vervanging door de iGo2.</p>",
    keyFeatures: ["Voorganger van de iGo2", "Onderhoud en reparatie door Fermeditech"],
    intendedUse: USE_PORTABLE.nl, safetyInfo: SAFETY_PORTABLE.nl, warrantyInfo: WARRANTY_FMT.nl,
  },
  en: {
    name: "DeVilbiss iGo",
    shortDescription: "Portable oxygen concentrator by DeVilbiss, predecessor of the iGo2. Fermeditech services and repairs this device.",
    fullDescription: "<p>The DeVilbiss iGo is the predecessor of the DeVilbiss iGo2. The manufacturer no longer supplies this model. Fermeditech services and repairs existing units. Contact us for parts, maintenance or advice on replacing it with the iGo2.</p>",
    keyFeatures: ["Predecessor of the iGo2", "Maintenance and repair by Fermeditech"],
    intendedUse: USE_PORTABLE.en, safetyInfo: SAFETY_PORTABLE.en, warrantyInfo: WARRANTY_FMT.en,
  },
});

{
  const W = w("Invacare geeft fabrieksgarantie volgens de garantievoorwaarden van Invacare.", "Invacare gives a manufacturer's warranty under Invacare's warranty terms.");
  add({
    key: "Invacare SOLO2", manufacturer: "Invacare", modelNumber: "TPO100B", sku: "FMT-INV-TPO100B",
    specs: { weight: 9, dimensions: "42.0 × 28.0 × 20.0", continuous_flow_max: 3, pulse_settings: "1–5 (400–2000 ml/min)", oxygen_concentration: "87–96", battery_runtime: "1.5–4.5 h", power_consumption: 135, noise_level: 40, faa_approved: true },
    images: [`${DH}pictures/MPIC002761_SOLO2_BE04.jpg`],
    documents: [
      { url: `${DH}product_docs/sales_docs/DSAL001937_4P_SOLO_EU.pdf`, type: "BROCHURE", locale: "en", title: { nl: "Brochure SOLO2 (Engels)", en: "SOLO2 sales brochure" } },
      { url: "https://www.dhcare.com/sites/eu/files/csv_migration/product_docs/technical_docs/DTEC009046_solO2.pdf", type: "MANUAL", locale: null, title: { nl: "Gebruiksaanwijzing SOLO2 (meertalig, met Nederlands)", en: "SOLO2 user manual (multilingual, incl. English)" } },
    ],
    related: [{ key: "SeQual Eclipse 5", type: "RELATED" }, { key: "GCE Zen-O", type: "RELATED" }],
    sources: [`${DH}product_docs/sales_docs/DSAL001937_4P_SOLO_EU.pdf`, "https://www.dhcare.com/respiratory-care/portable-oxygen-concentrator/solo2", "SOLO2 operator's manual 1026960D (model TPO100 / TPO100B)"],
  }, {
    nl: {
      name: "Invacare SOLO2",
      shortDescription: "Verrijdbare zuurstofconcentrator van Invacare met continue flow tot 3 l/min en vijf Sensi-Pulse-standen, te gebruiken op net, auto of accu.",
      fullDescription: "<p>De Invacare SOLO2 (TPO100B) is een transportabele zuurstofconcentrator die als enige zuurstofbron kan dienen: 's nachts, thuis en onderweg. Hij levert continue flow in 6 standen van 0,5 tot 3,0 l/min en pulse-flow in 5 standen. Een trolley met grote wielen en verstelbare greep wordt standaard meegeleverd.</p><h3>Sensi-Pulse</h3><p>Sensi-Pulse levert per minuut een constant zuurstofvolume (400 tot 2000 ml, stand 1 tot 5), ongeacht de ademfrequentie. De gevoelige trigger reageert al op −0,20 cm H₂O en geeft de zuurstof vroeg in de inademing.</p><h3>Eigenschappen</h3><ul><li>Continue flow 0,5–3,0 l/min (3 l/min op net en accu, 2 l/min op autovoeding)</li><li>Zuurstofconcentratie 87–96% met SensO2-bewaking</li><li>Minder dan 40 dB(A) bij alle pulse-standen en tot 2 l/min continu</li><li>Maximaal 135 W; voeding via net (100–240 V), auto (11–16 V) of uitneembare accumodule</li><li>Accuduur 4,5 tot 2,5 uur (pulse) of 4,5 tot 1,5 uur (continu)</li><li>HEPA-filter met messing vlamdover aan de uitgang, alle filters van buitenaf bereikbaar</li><li>Urenteller; FAA-goedgekeurd voor gebruik aan boord van commerciële vluchten</li></ul><p>Afmetingen 42 × 28 × 20 cm (h × b × l). Gewicht 9 kg zonder trolley. Geschikt tot 3046 m hoogte.</p>",
      keyFeatures: ["Continue flow tot 3 l/min", "5 Sensi-Pulse-standen", "Net, auto en accu", "Minder dan 40 dB(A)", "Trolley inbegrepen", "FAA-goedgekeurd"],
      intendedUse: USE_PORTABLE.nl, safetyInfo: SAFETY_PORTABLE.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Invacare SOLO2",
      shortDescription: "Transportable oxygen concentrator by Invacare with continuous flow up to 3 L/min and five Sensi-Pulse settings, powered by AC, DC or battery.",
      fullDescription: "<p>The Invacare SOLO2 (TPO100B) is a transportable oxygen concentrator designed to be a patient's single source of oxygen: at night, at home and on the move. It delivers continuous flow in 6 settings from 0.5 to 3.0 L/min and pulse flow in 5 settings. An easy-roll cart with large wheels and an adjustable handle is included.</p><h3>Sensi-Pulse</h3><p>Sensi-Pulse delivers a constant oxygen volume per minute (400 to 2000 ml, settings 1 to 5) whatever the breathing rate. The sensitive trigger responds to −0.20 cm H₂O and delivers the oxygen early in the breath.</p><h3>Features</h3><ul><li>Continuous flow 0.5–3.0 L/min (3 L/min on AC and battery, 2 L/min on DC)</li><li>Oxygen concentration 87–96% with SensO2 monitoring</li><li>Less than 40 dB(A) at all pulse settings and up to 2 L/min continuous</li><li>Maximum 135 W; powered by AC (100–240 V), DC (11–16 V) or a removable battery module</li><li>Battery time 4.5 to 2.5 hours (pulse) or 4.5 to 1.5 hours (continuous)</li><li>Patient-outlet HEPA filter with brass firebreak; all filters accessible from outside</li><li>Hour meter; FAA compliant for use on board commercial aircraft</li></ul><p>Dimensions 42 × 28 × 20 cm (h × w × l). Weight 9 kg without cart. For use up to 3046 m altitude.</p>",
      keyFeatures: ["Continuous flow up to 3 L/min", "5 Sensi-Pulse settings", "AC, DC and battery", "Less than 40 dB(A)", "Cart included", "FAA compliant"],
      intendedUse: USE_PORTABLE.en, safetyInfo: SAFETY_PORTABLE.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("CAIRE geeft fabrieksgarantie volgens de garantieverklaring van CAIRE.", "CAIRE gives a manufacturer's warranty under the CAIRE warranty statement.");
  add({
    key: "AirSep Focus", manufacturer: "AirSep", modelNumber: null, sku: "FMT-AIR-FOCUS",
    specs: { weight: 0.8, dimensions: "16.4 × 12.2 × 6.1", pulse_settings: "1 (17.25 ml ± 10%)", oxygen_concentration: "90 (−3 / +5.5)", battery_runtime: "≈ 1.5 h · ≈ 4 h (AirBelt)", faa_approved: true },
    images: [],
    documents: [],
    existingManualLocale: "en",
    related: [{ key: "SeQual Eclipse 5", type: "RELATED" }, { key: "Inogen One G5", type: "RELATED" }],
    sources: ["https://www.caireinc.com/wp-content/uploads/CAIRE_FocusUserManual.pdf (MN170-1 rev G, Focus Specifications)"],
  }, {
    nl: {
      name: "AirSep Focus",
      shortDescription: "Zeer kleine draagbare zuurstofconcentrator van AirSep (CAIRE) van slechts 0,8 kg, met pulse-dosering en FAA-goedkeuring.",
      fullDescription: "<p>De AirSep Focus is een van de kleinste draagbare zuurstofconcentratoren: het apparaat weegt 0,8 kg (accu 0,2 kg) en is 16,4 cm hoog. Het levert zuurstof via pulse-dosering in één stand, gelijkwaardig aan een continue flow van 2 l/min volgens de fabrikant.</p><h3>Eigenschappen</h3><ul><li>Pulse-dosis 17,25 ml ± 10%, zuurstofconcentratie 90% (−3 / +5,5%)</li><li>Accuduur circa 1,5 uur per accu, circa 4 uur met de optionele AirBelt-accu</li><li>Opladen in 4 uur (AirBelt 3 uur)</li><li>Net- (100–240 V) en autovoeding (11–16 V)</li><li>Meldingen: canule los, ademfrequentie, storing, service, lege accu</li><li>FAA-goedgekeurd voor gebruik aan boord van vliegtuigen</li></ul><p>Afmetingen 16,4 × 12,2 × 6,1 cm (h × b × d). Gebruik bij 5–40 °C en tot 3048 m hoogte.</p>",
      keyFeatures: ["Slechts 0,8 kg", "Pulse-dosering", "Optionele AirBelt-accu (4 uur)", "Net en auto", "FAA-goedgekeurd", "Heel compact formaat"],
      intendedUse: USE_PORTABLE.nl, safetyInfo: SAFETY_PORTABLE.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "AirSep Focus",
      shortDescription: "Very small portable oxygen concentrator by AirSep (CAIRE) weighing just 0.8 kg, with pulse dose and FAA approval.",
      fullDescription: "<p>The AirSep Focus is one of the smallest portable oxygen concentrators: it weighs 0.8 kg (battery 0.2 kg) and is 16.4 cm high. It delivers oxygen by pulse dose in one setting, which the manufacturer rates as equivalent to a continuous flow of 2 L/min.</p><h3>Features</h3><ul><li>Pulse dose 17.25 ml ± 10%, oxygen concentration 90% (−3 / +5.5%)</li><li>Battery time about 1.5 hours per battery, about 4 hours with the optional AirBelt battery</li><li>Recharges in 4 hours (AirBelt 3 hours)</li><li>AC (100–240 V) and DC (11–16 V) power</li><li>Alerts: cannula disconnect, breath rate, malfunction, service required, low battery</li><li>FAA approved for use on board aircraft</li></ul><p>Dimensions 16.4 × 12.2 × 6.1 cm (h × w × d). Use at 5–40 °C and up to 3048 m altitude.</p>",
      keyFeatures: ["Only 0.8 kg", "Pulse dose", "Optional AirBelt battery (4 hours)", "AC and DC", "FAA approved", "Very compact"],
      intendedUse: USE_PORTABLE.en, safetyInfo: SAFETY_PORTABLE.en, warrantyInfo: W.en,
    },
  });
}

// ---------- Filling systems and cylinders

{
  const W = w("Invacare geeft fabrieksgarantie volgens de garantievoorwaarden van Invacare.", "Invacare gives a manufacturer's warranty under Invacare's warranty terms.");
  const brochure = { url: `${DH}product_docs/sales_docs/DSAL004398_4P%20Homefill2_EU.pdf`, type: "BROCHURE" as const, locale: "en", title: { nl: "Brochure HomeFill II (Engels)", en: "HomeFill II sales brochure" } };
  add({
    key: "Invacare HomeFill II", manufacturer: "Invacare", modelNumber: "IOH200AW", sku: "FMT-INV-IOH200AW",
    specs: { weight: 15, dimensions: "38.0 × 51.5 × 40.0", oxygen_concentration: "> 90", power_consumption: 175 },
    images: [`${DH}pictures/MPIC015538_HOMEFILL2%20CV05.jpg`],
    documents: [
      brochure,
      { url: `${DH}product_docs/technical_docs/DTEC011099_60001253.pdf`, type: "MANUAL", locale: "en", title: { nl: "Gebruiksaanwijzing HomeFill II (Engels)", en: "HomeFill II user manual" } },
      { url: `${DH}product_docs/quality_docs/DQUA004135_Homefill_Compressor_Declaration%20of%20Conformity.pdf`, type: "CERTIFICATE", locale: "en", title: { nl: "EU-conformiteitsverklaring HomeFill II-compressor", en: "HomeFill II compressor EU declaration of conformity" } },
    ],
    related: [{ key: "HomeFill-cilinders", type: "ACCESSORY" }, { key: "Invacare Platinum 9", type: "COMPATIBLE" }, { key: "Invacare Perfecto2 V", type: "COMPATIBLE" }, { key: "DeVilbiss iFill", type: "RELATED" }],
    sources: [`${DH}product_docs/sales_docs/DSAL004398_4P%20Homefill2_EU.pdf`, "https://www.dhcare.com/respiratory-care/oxygen-compressor-and-oxygen-bottles/invacare-homefill-ii-oxygen-compressor-cylinders"],
  }, {
    nl: {
      name: "Invacare HomeFill II",
      shortDescription: "Vulsysteem van Invacare waarmee u thuis zelf lichte zuurstofcilinders vult vanuit een Invacare-zuurstofconcentrator.",
      fullDescription: "<p>Met de Invacare HomeFill II vult u thuis zelf zuurstofcilinders voor onderweg. Een meertraps compressor perst zuurstof uit een daarvoor uitgeruste Invacare-concentrator (zoals de Perfecto2 V of Platinum 9) in lichte aluminium cilinders. Zo hoeft u niet te wachten op leveringen.</p><h3>Eigenschappen</h3><ul><li>Werkt alleen aangesloten op een geschikte Invacare-zuurstofconcentrator</li><li>Patient Priority: het vulproces wordt automatisch geregeld en garandeert meer dan 90% zuurstof in de cilinder</li><li>OxyLock-koppeling: cilinder aansluiten, compressor aanzetten; na het vullen schakelt het apparaat zichzelf uit</li><li>Vultijd circa 1 uur 15 minuten (1-litercilinder) of 2 uur 5 minuten (1,7-litercilinder)</li><li>Voorpaneel met aan/uit-schakelaar en lampjes voor de vulstatus; urenteller</li><li>Handgreep achter voor eenvoudig vervoer</li><li>In combinatie met de Platinum 9 ook geschikt voor gebruikers met een hoge flow</li></ul><p>Afmetingen 40 × 51,5 × 38 cm (l × b × h), gewicht 15 kg, 230 V 50 Hz, 175 W.</p>",
      keyFeatures: ["Zelf cilinders vullen", "Meer dan 90% zuurstof in de cilinder", "OxyLock-koppeling", "Schakelt automatisch uit", "Vultijd vanaf 1 uur 15 minuten", "175 W"],
      intendedUse: "Vult Invacare HomeFill-zuurstofcilinders thuis met zuurstof uit een geschikte Invacare-concentrator, voor mensen die op voorschrift van een arts zuurstof gebruiken en onderweg een cilinder nodig hebben.",
      safetyInfo: SAFETY_FILL.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Invacare HomeFill II",
      shortDescription: "Filling system by Invacare for filling lightweight oxygen cylinders at home from an Invacare oxygen concentrator.",
      fullDescription: "<p>With the Invacare HomeFill II you fill oxygen cylinders for use on the move at home. A multi-stage compressor compresses oxygen from a specially equipped Invacare concentrator (such as the Perfecto2 V or Platinum 9) into lightweight aluminium cylinders, so you do not have to wait for deliveries.</p><h3>Features</h3><ul><li>Only works connected to a suitable Invacare oxygen concentrator</li><li>Patient Priority: the fill process is controlled automatically and guarantees more than 90% oxygen in the cylinder</li><li>OxyLock coupling: connect the cylinder, switch on the compressor; the device switches off by itself after filling</li><li>Fill time about 1 hour 15 minutes (1-litre cylinder) or 2 hours 5 minutes (1.7-litre cylinder)</li><li>Front panel with on/off switch and fill status lights; hour meter</li><li>Rear handle for easy transport</li><li>Combined with the Platinum 9 also suitable for high-flow users</li></ul><p>Dimensions 40 × 51.5 × 38 cm (l × w × h), weight 15 kg, 230 V 50 Hz, 175 W.</p>",
      keyFeatures: ["Fill cylinders at home", "More than 90% oxygen in the cylinder", "OxyLock coupling", "Switches off automatically", "Fill time from 1 hour 15 minutes", "175 W"],
      intendedUse: "Fills Invacare HomeFill oxygen cylinders at home with oxygen from a suitable Invacare concentrator, for people who use oxygen on a physician's prescription and need a cylinder on the move.",
      safetyInfo: SAFETY_FILL.en, warrantyInfo: W.en,
    },
  });
  add({
    key: "HomeFill-cilinders", manufacturer: "Invacare", modelNumber: null, sku: "FMT-INV-HFCYL",
    specs: { oxygen_concentration: "> 90" },
    images: [],
    documents: [
      brochure,
      { url: `${DH}product_docs/technical_docs/DTEC008483_1167426buser_manual_cilinder_continuos_valve_nl_fr.pdf`, type: "MANUAL", locale: "nl", title: { nl: "Gebruiksaanwijzing HomeFill-cilinder met continue-flowregelaar (Nederlands, Frans)", en: "HomeFill cylinder with continuous flow regulator user manual (Dutch, French)" } },
      { url: `${DH}product_docs/quality_docs/DQUA004134_Homefill_Cylinder_Assemblies_Declaration%20of%20Conformity.pdf`, type: "CERTIFICATE", locale: "en", title: { nl: "EU-conformiteitsverklaring HomeFill-cilinders", en: "HomeFill cylinder assemblies EU declaration of conformity" } },
    ],
    related: [{ key: "Invacare HomeFill II", type: "COMPATIBLE" }],
    sources: [`${DH}product_docs/sales_docs/DSAL004398_4P%20Homefill2_EU.pdf`, "https://www.dhcare.com/respiratory-care/oxygen-compressor-and-oxygen-bottles/invacare-homefill-ii-oxygen-compressor-cylinders"],
  }, {
    nl: {
      name: "HomeFill-cilinders",
      shortDescription: "Lichte aluminium zuurstofcilinders van Invacare met geïntegreerde regelaar of zuurstofspaarder, te vullen met het HomeFill II-systeem.",
      fullDescription: "<p>HomeFill-cilinders zijn lichte aluminium cilinders die u thuis vult met het Invacare HomeFill II-systeem. Ze hebben een geïntegreerde regelaar en een beschermkap met inhoudsmeter, en passen in een draagtas die u over de schouder draagt.</p><h3>Uitvoeringen</h3><ul><li><strong>Cilinder met zuurstofspaarder</strong> (1 en 1,7 liter): instelbaar van stand 1 tot 5, gelijkwaardig aan 1 tot 5 l/min. Gebruiksduur 1-litercilinder: circa 10 uur 6 minuten (stand 1) tot 3 uur 12 minuten (stand 5); 1,7-litercilinder: circa 15 uur (stand 1) tot 4 uur 48 minuten (stand 5).</li><li><strong>Cilinder met continue flow</strong> (1,7 liter): instelbaar van 0,25 tot 6 l/min. Gebruiksduur circa 16 uur 45 minuten bij 0,25 l/min, 4 uur 12 minuten bij 1 l/min en 2 uur bij 2 l/min.</li></ul><p>Vultijd met de HomeFill II: circa 1 uur 15 minuten (1 liter) of 2 uur 5 minuten (1,7 liter). Alle tijden zijn bij benadering, volgens Invacare.</p>",
      keyFeatures: ["Lichte aluminium cilinders", "Met zuurstofspaarder of continue flow", "1 of 1,7 liter", "Inhoudsmeter en beschermkap", "Thuis te vullen met HomeFill II", "Draagtas voor de schouder"],
      intendedUse: "Draagbare zuurstofvoorraad voor onderweg voor mensen die op voorschrift van een arts zuurstof gebruiken. Gebruik alleen de voorgeschreven instelling.",
      safetyInfo: SAFETY_FILL.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "HomeFill cylinders",
      shortDescription: "Lightweight aluminium oxygen cylinders by Invacare with integrated regulator or conserver, filled at home with the HomeFill II system.",
      fullDescription: "<p>HomeFill cylinders are lightweight aluminium cylinders that you fill at home with the Invacare HomeFill II system. They have an integrated regulator and a protective cap with contents gauge, and fit in a carry bag worn over the shoulder.</p><h3>Versions</h3><ul><li><strong>Conserver cylinder</strong> (1 and 1.7 litre): adjustable from setting 1 to 5, equivalent to 1 to 5 L/min. Use time 1-litre cylinder: about 10 hours 6 minutes (setting 1) to 3 hours 12 minutes (setting 5); 1.7-litre cylinder: about 15 hours (setting 1) to 4 hours 48 minutes (setting 5).</li><li><strong>Continuous flow cylinder</strong> (1.7 litre): adjustable from 0.25 to 6 L/min. Use time about 16 hours 45 minutes at 0.25 L/min, 4 hours 12 minutes at 1 L/min and 2 hours at 2 L/min.</li></ul><p>Fill time with the HomeFill II: about 1 hour 15 minutes (1 litre) or 2 hours 5 minutes (1.7 litre). All times are approximate, according to Invacare.</p>",
      keyFeatures: ["Lightweight aluminium cylinders", "Conserver or continuous flow", "1 or 1.7 litre", "Contents gauge and protective cap", "Filled at home with HomeFill II", "Shoulder carry bag"],
      intendedUse: "Portable oxygen supply on the move for people who use oxygen on a physician's prescription. Only use the prescribed setting.",
      safetyInfo: SAFETY_FILL.en, warrantyInfo: W.en,
    },
  });
}

{
  const W = w("Drive DeVilbiss geeft fabrieksgarantie volgens de garantievoorwaarden van Drive DeVilbiss.", "Drive DeVilbiss gives a manufacturer's warranty under Drive DeVilbiss's warranty terms.");
  const I = `${DRIVE_DE}iFill/images/`;
  add({
    key: "DeVilbiss iFill", manufacturer: "DeVilbiss", modelNumber: "535I", sku: "FMT-DEV-535I",
    specs: { weight: 30, dimensions: "72.5 × 57.0 × 31.0", oxygen_concentration: "93 ± 3" },
    images: [
      `${I}8359/image-thumb__8359__product-detail-slider-big/535I_hauptbild@2x.jpg`,
      `${I}3093/image-thumb__3093__product-detail-slider-big/535I_iFill_Detailbild_01@2x.jpg`,
      `${I}3094/image-thumb__3094__product-detail-slider-big/535I_iFill_Detailbild_02@2x.jpg`,
      `${I}3095/image-thumb__3095__product-detail-slider-big/535I_iFill_Anwendungsbild@2x.jpg`,
    ],
    documents: [
      { url: `${DRIVE_DE}iFill/pdf/iFill%20User%20Manual/SE-535I%20Rev%20G_FINAL.pdf`, type: "MANUAL", locale: null, title: { nl: "Gebruiksaanwijzing iFill (meertalig, met Nederlands)", en: "iFill user manual (multilingual, incl. English)" } },
      { url: `${DRIVE_DE}iFill/pdf/DoC/535__EU_MDR_Declaration_of_Conformity.docx.pdf`, type: "CERTIFICATE", locale: "en", title: { nl: "EU-conformiteitsverklaring (MDR) iFill", en: "iFill EU MDR declaration of conformity" } },
    ],
    related: [{ key: "DeVilbiss Compact 525", type: "COMPATIBLE" }, { key: "Invacare HomeFill II", type: "RELATED" }],
    sources: ["https://drivemedical.de/de/produkte/atemwegstherapie/sauerstofftherapie/productdetail/ifill", "https://drivemedical.co.uk/respiratory/oxygen-therapy/5-litre-oxygen-concentrator (auxiliary port for transfill systems)"],
  }, {
    nl: {
      name: "DeVilbiss iFill",
      shortDescription: "Zuurstofvulstation van Drive DeVilbiss waarmee u thuis zelf zuurstofcilinders vult, aangesloten op de Compact 525-concentrator.",
      fullDescription: "<p>Met het DeVilbiss iFill-vulstation (535I) vult u thuis zelf zuurstofcilinders voor onderweg. Het station wordt aangesloten op de extra zuurstofuitgang van de DeVilbiss Compact 525-concentrator en vult de cilinders met zuurstof van 93% ± 3% bij een gemiddelde vuldruk van 138 bar.</p><h3>Eigenschappen</h3><ul><li>Verschillende cilindermaten voor elk gebruik</li><li>Overal in huis te plaatsen en direct klaar voor gebruik</li><li>Eenvoudige bediening, betrouwbaar en veilig</li><li>Cilinders zo vaak bijvullen als nodig, zonder te wachten op leveringen</li><li>Zuurstofconcentratie 93% ± 3%</li></ul><p>Afmetingen 72,5 × 57 × 31 cm (h × b × l), gewicht 30 kg met toebehoren, 230 V 50 Hz.</p>",
      keyFeatures: ["Zelf cilinders vullen", "Gemiddelde vuldruk 138 bar", "93% ± 3% zuurstof", "Werkt met de Compact 525", "Verschillende cilindermaten", "Onafhankelijk van leveringen"],
      intendedUse: "Vult DeVilbiss-zuurstofcilinders thuis met zuurstof uit een DeVilbiss Compact 525-concentrator, voor mensen die op voorschrift van een arts zuurstof gebruiken en onderweg een cilinder nodig hebben.",
      safetyInfo: SAFETY_FILL.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "DeVilbiss iFill",
      shortDescription: "Oxygen filling station by Drive DeVilbiss for filling oxygen cylinders at home, connected to the Compact 525 concentrator.",
      fullDescription: "<p>With the DeVilbiss iFill filling station (535I) you fill oxygen cylinders for use on the move at home. The station connects to the auxiliary oxygen port of the DeVilbiss Compact 525 concentrator and fills cylinders with 93% ± 3% oxygen at an average fill pressure of 138 bar.</p><h3>Features</h3><ul><li>Several cylinder sizes for every need</li><li>Can be placed anywhere in the home and is ready to use straight away</li><li>Easy to use, reliable and safe</li><li>Refill cylinders as often as needed, without waiting for deliveries</li><li>Oxygen concentration 93% ± 3%</li></ul><p>Dimensions 72.5 × 57 × 31 cm (h × w × l), weight 30 kg with accessories, 230 V 50 Hz.</p>",
      keyFeatures: ["Fill cylinders at home", "Average fill pressure 138 bar", "93% ± 3% oxygen", "Works with the Compact 525", "Several cylinder sizes", "Independent of deliveries"],
      intendedUse: "Fills DeVilbiss oxygen cylinders at home with oxygen from a DeVilbiss Compact 525 concentrator, for people who use oxygen on a physician's prescription and need a cylinder on the move.",
      safetyInfo: SAFETY_FILL.en, warrantyInfo: W.en,
    },
  });
}

// ---------- Liquid oxygen

{
  const W = w("CAIRE geeft fabrieksgarantie volgens de garantieverklaring van CAIRE.", "CAIRE gives a manufacturer's warranty under the CAIRE warranty statement.");
  add({
    key: "Caire vloeibare-zuurstofreservoirs en strollers", manufacturer: "Caire", modelNumber: null, sku: "FMT-CAI-LOX",
    specs: { continuous_flow_max: 6 },
    images: [`${CAIRE_UP}LoxReservoirFam.jpg`, `${CAIRE_UP}Sprint-Stroller_product.aspx_.jpeg`, `${CAIRE_UP}Sprint-Stroller-Jerry-Ann_product.aspx_.jpeg`],
    documents: [
      { url: "https://files.caireinc.com/CutSheets-Lit/ML-LOX0014.pdf", type: "DATASHEET", locale: "en", title: { nl: "Productblad Sprint en Stroller (Engels)", en: "Sprint and Stroller cut sheet" } },
      { url: "https://files.caireinc.com/Manuals/MN236-C4.pdf", type: "MANUAL", locale: null, title: { nl: "Gebruiksaanwijzing Sprint, Stroller en Hi Flow Stroller (meertalig, met Nederlands)", en: "Sprint, Stroller and Hi Flow Stroller user manual (multilingual, incl. English)" } },
    ],
    related: [],
    sources: ["https://www.caireinc.com/product/liquid-o2-reservoirs/", "https://www.caireinc.com/product/caire-sprint-and-stroller/", "https://files.caireinc.com/CutSheets-Lit/ML-LOX0014.pdf"],
  }, {
    nl: {
      name: "Caire vloeibare-zuurstofreservoirs en strollers",
      shortDescription: "Vloeibare-zuurstofsystemen van CAIRE: een reservoir voor thuis en lichte draagbare Sprint- en Stroller-units voor onderweg, met continue flow tot 6 l/min.",
      fullDescription: "<p>Een vloeibare-zuurstofsysteem van CAIRE bestaat uit een reservoir voor thuis en een draagbare unit. Het reservoir (meer dan 55 kg, hoger dan 75 cm) staat vast in huis, bevat vloeibare zuurstof en wordt gebruikt om de draagbare unit te vullen. U kunt ook rechtstreeks uit het reservoir zuurstof gebruiken. Uw zuurstofleverancier vult of wisselt het reservoir om de paar weken.</p><h3>Reservoirs</h3><p>CAIRE levert reservoirs van de compacte Liberator 20 tot de grote Liberator 60, met verschillende vulkoppelingen zodat ze passen bij bestaande draagbare units.</p><h3>Draagbare units: Sprint en Stroller</h3><ul><li><strong>Sprint</strong>: 0,68 kg vloeibare zuurstof (513 liter gas), 2,72 kg gevuld, 29,8 cm hoog, circa 4,3 uur bij 2 l/min</li><li><strong>Stroller</strong>: 1,36 kg vloeibare zuurstof (1026 liter gas), 3,63 kg gevuld, 34,3 cm hoog, circa 8,5 uur bij 2 l/min</li><li>Flowstanden: 0,25 – 0,5 – 0,75 – 1 – 1,5 – 2 – 2,5 – 3 – 4 – 5 – 6 l/min</li><li>Werkdruk 20 psi (137 kPa), normale verdamping 0,57 kg per dag</li><li>Vulling aan de zijkant of bovenkant; inhoudsmeter met led of weegschaal</li><li>Ergonomisch gebogen vorm, zachte draagtas, rugzak en trolley als toebehoren</li></ul>",
      keyFeatures: ["Reservoir voor thuis", "Sprint: 2,72 kg gevuld", "Stroller: tot circa 8,5 uur bij 2 l/min", "Continue flow tot 6 l/min", "Ook rechtstreeks uit het reservoir", "Stil, zonder stroom"],
      intendedUse: "Levert zuurstof aan mensen die op voorschrift van een arts zuurstof gebruiken, thuis vanuit het reservoir en onderweg met een draagbare unit. Gebruik alleen de voorgeschreven flow.",
      safetyInfo: SAFETY_LOX.nl, warrantyInfo: W.nl,
    },
    en: {
      name: "Caire liquid oxygen reservoirs and strollers",
      shortDescription: "CAIRE liquid oxygen systems: a reservoir for the home and lightweight Sprint and Stroller portables for on the move, with continuous flow up to 6 L/min.",
      fullDescription: "<p>A CAIRE liquid oxygen system consists of a home reservoir and a portable unit. The reservoir (over 55 kg, over 75 cm high) stays in the home, holds liquid oxygen and is used to fill the portable unit. You can also breathe oxygen directly from the reservoir. Your oxygen supplier refills or exchanges the reservoir every few weeks.</p><h3>Reservoirs</h3><p>CAIRE offers reservoirs from the compact Liberator 20 to the large Liberator 60, with several fill connectors to match existing portable units.</p><h3>Portables: Sprint and Stroller</h3><ul><li><strong>Sprint</strong>: 0.68 kg liquid oxygen (513 litres of gas), 2.72 kg filled, 29.8 cm high, about 4.3 hours at 2 L/min</li><li><strong>Stroller</strong>: 1.36 kg liquid oxygen (1026 litres of gas), 3.63 kg filled, 34.3 cm high, about 8.5 hours at 2 L/min</li><li>Flow settings: 0.25 – 0.5 – 0.75 – 1 – 1.5 – 2 – 2.5 – 3 – 4 – 5 – 6 L/min</li><li>Operating pressure 20 psi (137 kPa), normal evaporation 0.57 kg per day</li><li>Side or top fill; LED or scale contents gauge</li><li>Ergonomic curved shape, soft case, backpack and cart accessories</li></ul>",
      keyFeatures: ["Reservoir for the home", "Sprint: 2.72 kg filled", "Stroller: about 8.5 hours at 2 L/min", "Continuous flow up to 6 L/min", "Can be used directly from the reservoir", "Silent, no electricity"],
      intendedUse: "Supplies oxygen to people who use oxygen on a physician's prescription, at home from the reservoir and on the move with a portable unit. Only use the prescribed flow.",
      safetyInfo: SAFETY_LOX.en, warrantyInfo: W.en,
    },
  });
}

export const PRODUCT_CONTENT: ProductContent[] = items.map((p) => ({ ...p, ...texts[p.key]! }));

/** Manufacturers to create (active) when missing, and manufacturers left without products to deactivate. */
export const NEW_MANUFACTURERS = ["Nidek Medical"];
export const RETIRED_MANUFACTURERS = ["Drive DeVilbiss"];
