// Initial CMS content. Based ONLY on facts published on fermeditech.nl (docs/01-reference-audit.md).
// Pages whose source content is missing/placeholder, and every legal/medical page, are seeded as
// DRAFT or IN_REVIEW so nothing unverified goes live (docs/09 Q1–Q3, Q11).

type Status = "DRAFT" | "IN_REVIEW" | "PUBLISHED";
interface Section { type: string; data: unknown }
interface Tr { title: string; slug: string; summary?: string; seo: { title: string; description: string }; status: Status; sections: Section[] }
export interface PageSeed { key: string; systemKey?: string; template: string; sortOrder: number; nl: Tr; en: Tr }

const EMERGENCY_NL = "Is er sprake van direct medisch gevaar? Bel 112 en neem contact op met uw arts of zorgverlener. Wacht niet op een reactie via de website.";
const EMERGENCY_EN = "Is someone in immediate medical danger? Call 112 (or your local emergency number) and contact your doctor or care provider. Do not wait for a response through the website.";

const services = (l: "nl" | "en") =>
  l === "nl"
    ? [
        { icon: "wrench", title: "Onderhoud en reparatie", text: "Periodiek onderhoud en reparaties van stationaire en draagbare zuurstofconcentratoren.", href: "/nl/diensten/onderhoud-en-reparatie", image: null },
        { icon: "plane", title: "Vakantielevering", text: "Zuurstofapparatuur op uw vakantieadres, in Nederland en daarbuiten.", href: "/nl/vakantielevering", image: null },
        { icon: "alert", title: "24/7 Storingsdienst", text: "Dag en nacht bereikbaar bij een storing aan uw zuurstofapparatuur.", href: "/nl/diensten/storingsdienst", image: null },
        { icon: "cart", title: "Verkoop en verhuur", text: "Mobiele en stationaire zuurstofconcentratoren te koop of te huur.", href: "/nl/diensten/verkoop-en-verhuur", image: null },
        { icon: "graduation", title: "Trainingen", text: "Praktijktrainingen op locatie voor zorgorganisaties en zorgprofessionals.", href: "/nl/diensten/trainingen", image: null },
        { icon: "lightbulb", title: "Advies op maat", text: "Advies over de apparatuur die past bij uw situatie en organisatie.", href: "/nl/diensten/advies-op-maat", image: null },
      ]
    : [
        { icon: "wrench", title: "Maintenance and repair", text: "Periodic maintenance and repairs for stationary and portable oxygen concentrators.", href: "/en/services/maintenance-and-repair", image: null },
        { icon: "plane", title: "Holiday oxygen delivery", text: "Oxygen equipment delivered to your holiday address, in the Netherlands and beyond.", href: "/en/holiday-oxygen", image: null },
        { icon: "alert", title: "24/7 Breakdown service", text: "Reachable day and night when your oxygen equipment fails.", href: "/en/services/breakdown-service", image: null },
        { icon: "cart", title: "Sales and rental", text: "Portable and stationary oxygen concentrators for sale or rent.", href: "/en/services/sales-and-rental", image: null },
        { icon: "graduation", title: "Training", text: "Practical on-site training for care organisations and healthcare professionals.", href: "/en/services/training", image: null },
        { icon: "lightbulb", title: "Tailored advice", text: "Advice on the equipment that fits your situation and organisation.", href: "/en/services/tailored-advice", image: null },
      ];

const contactCta = (l: "nl" | "en"): Section => ({
  type: "cta",
  data:
    l === "nl"
      ? { title: "Vragen of een aanvraag?", text: "Neem contact op met onze klantenservice. Wij helpen u graag verder.", primary: { label: "Contact opnemen", href: "/nl/contact" }, secondary: { label: "Bel 036 230 28 66", href: "tel:+31362302866" }, tone: "primary" }
      : { title: "Questions or a request?", text: "Contact our customer service team. We are happy to help.", primary: { label: "Contact us", href: "/en/contact" }, secondary: { label: "Call +31 36 230 28 66", href: "tel:+31362302866" }, tone: "primary" },
});

export const PAGES: PageSeed[] = [
  {
    key: "home", systemKey: "home", template: "landing", sortOrder: 0,
    nl: {
      title: "Home", slug: "", status: "PUBLISHED",
      seo: { title: "Fermeditech | Zuurstofapparatuur, onderhoud en 24/7 service", description: "Onderhoud, reparatie, verkoop en verhuur van zuurstofconcentratoren, 24/7 storingsdienst en vakantielevering. Fermeditech in Almere." },
      sections: [
        { type: "hero", data: { slides: [{ eyebrow: "Medische technologie", title: "Geavanceerde medische technologie. Zorg waarop u kunt vertrouwen.", text: "Betrouwbare zuurstofapparatuur, vakkundig onderhoud en persoonlijke ondersteuning, waar het leven u ook brengt.", image: null, mobileImage: null, primaryCta: { label: "Onze diensten", href: "/nl/diensten" }, secondaryCta: { label: "Contact opnemen", href: "/nl/contact" }, isVisible: true }] } },
        { type: "quickLinks", data: { title: "Direct geregeld", items: [
          { icon: "alert", title: "Storing melden", text: "24/7 bereikbaar", href: "/nl/diensten/storingsdienst" },
          { icon: "wrench", title: "Onderhoud aanvragen", text: "Periodiek onderhoud en reparatie", href: "/nl/diensten/onderhoud-en-reparatie" },
          { icon: "cart", title: "Kopen of huren", text: "Mobiel en stationair", href: "/nl/diensten/verkoop-en-verhuur" },
          { icon: "plane", title: "Vakantielevering", text: "Zuurstof op uw vakantieadres", href: "/nl/vakantielevering" },
        ] } },
        { type: "serviceCards", data: { title: "Onze diensten", intro: "Van onderhoud en reparatie tot verhuur en training: Fermeditech ondersteunt gebruikers en zorgorganisaties bij alles rond zuurstofapparatuur.", items: services("nl") } },
        { type: "trust", data: { title: "Waarom Fermeditech", items: [
          { icon: "award", title: "Gecertificeerde technici", text: "Onze technici zijn gecertificeerd en getraind door fabrikanten." },
          { icon: "shield", title: "Volgens fabrieksvoorschriften", text: "Onderhoud en reparatie volgens de eisen van de fabrikant, met originele onderdelen." },
          { icon: "clock", title: "24/7 bereikbaar", text: "Bij een storing staan wij dag en nacht voor u klaar." },
          { icon: "truck", title: "Door heel Nederland", text: "Levering door heel Nederland, inclusief de Waddeneilanden." },
        ] } },
        contactCta("nl"),
      ],
    },
    en: {
      title: "Home", slug: "", status: "PUBLISHED",
      seo: { title: "Fermeditech | Oxygen equipment, maintenance and 24/7 service", description: "Maintenance, repair, sales and rental of oxygen concentrators, a 24/7 breakdown service and holiday oxygen delivery. Fermeditech, Almere (NL)." },
      sections: [
        { type: "hero", data: { slides: [{ eyebrow: "", title: "Advanced Medical Technology. Trusted Care.", text: "Reliable oxygen equipment, professional maintenance and dedicated support wherever life takes you.", image: null, mobileImage: null, primaryCta: { label: "Our services", href: "/en/services" }, secondaryCta: { label: "Contact us", href: "/en/contact" }, isVisible: true }] } },
        { type: "quickLinks", data: { title: "Get help quickly", items: [
          { icon: "alert", title: "Report a breakdown", text: "Available 24/7", href: "/en/services/breakdown-service" },
          { icon: "wrench", title: "Request maintenance", text: "Periodic maintenance and repair", href: "/en/services/maintenance-and-repair" },
          { icon: "cart", title: "Buy or rent", text: "Portable and stationary", href: "/en/services/sales-and-rental" },
          { icon: "plane", title: "Holiday oxygen", text: "Oxygen at your holiday address", href: "/en/holiday-oxygen" },
        ] } },
        { type: "serviceCards", data: { title: "Our services", intro: "", items: services("en") } },
        { type: "trust", data: { title: "Why Fermeditech", items: [
          { icon: "award", title: "Certified technicians", text: "Our technicians are certified and trained by manufacturers." },
          { icon: "shield", title: "To manufacturer standards", text: "Maintenance and repair according to manufacturer requirements, using original parts." },
          { icon: "clock", title: "Available 24/7", text: "When your equipment fails, we are there day and night." },
          { icon: "truck", title: "Across the Netherlands", text: "Delivery throughout the Netherlands, including the Wadden Islands." },
        ] } },
        contactCta("en"),
      ],
    },
  },
  {
    key: "services", template: "default", sortOrder: 10,
    nl: { title: "Onze diensten", slug: "diensten", status: "PUBLISHED", summary: "Alles rond zuurstofapparatuur, onder één dak.",
      seo: { title: "Onze diensten | Fermeditech", description: "Onderhoud en reparatie, 24/7 storingsdienst, vakantielevering, verkoop en verhuur, trainingen en advies voor zuurstofapparatuur." },
      sections: [{ type: "serviceCards", data: { title: "", intro: "Fermeditech biedt diensten voor gebruikers van zuurstofapparatuur, zorgprofessionals en zorgorganisaties.", items: services("nl") } }, contactCta("nl")] },
    en: { title: "Our services", slug: "services", status: "PUBLISHED", summary: "",
      seo: { title: "Our services | Fermeditech", description: "Maintenance and repair, 24/7 breakdown service, holiday delivery, sales and rental, training and advice for oxygen equipment." },
      sections: [{ type: "serviceCards", data: { title: "", intro: "", items: services("en") } }, contactCta("en")] },
  },
  {
    key: "maintenance", template: "service", sortOrder: 11,
    nl: { title: "Onderhoud en reparatie", slug: "diensten/onderhoud-en-reparatie", status: "PUBLISHED", summary: "",
      seo: { title: "Onderhoud en reparatie zuurstofconcentratoren | Fermeditech", description: "Periodiek onderhoud, reparaties door gecertificeerde technici en service op locatie voor stationaire en draagbare zuurstofconcentratoren." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>Onderhoud en reparatie van vrijwel elk type zuurstofconcentrator, bij u thuis of op locatie.</p><h2>Wat wij doen</h2><ul><li><strong>Periodiek onderhoud</strong> om uw apparatuur betrouwbaar te laten werken.</li><li><strong>Reparaties</strong> door gecertificeerde technici.</li><li><strong>Service op locatie</strong>, bij u thuis of in uw zorginstelling.</li></ul><h2>Volgens de regels</h2><p>Reparaties en onderhoud voeren wij uit volgens de voorschriften van de fabrikant en de Europese verordening voor medische hulpmiddelen (MDR, EU 2017/745), met originele onderdelen.</p>" } },
        { type: "cta", data: { title: "Storing aan uw apparaat?", text: "Onze storingsdienst is 24 uur per dag, 7 dagen per week bereikbaar.", primary: { label: "Naar de storingsdienst", href: "/nl/diensten/storingsdienst" }, secondary: { label: "Onderhoud afspreken", href: "/nl/contact" }, tone: "light" } },
      ] },
    en: { title: "Maintenance and repair", slug: "services/maintenance-and-repair", status: "PUBLISHED", summary: "",
      seo: { title: "Oxygen concentrator maintenance and repair | Fermeditech", description: "Periodic maintenance, repairs by certified technicians and on-site service for stationary and portable oxygen concentrators." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>Maintenance and repair of almost every type of oxygen concentrator, at your home or on site.</p><h2>What we do</h2><ul><li><strong>Periodic maintenance</strong> to keep your equipment working reliably.</li><li><strong>Repairs</strong> by certified technicians.</li><li><strong>On-site service</strong> at your home or care facility.</li></ul><h2>By the rules</h2><p>We carry out repairs and maintenance according to the manufacturer's instructions and the EU Medical Device Regulation (MDR, EU 2017/745), using original parts.</p>" } },
        { type: "cta", data: { title: "Is your device not working?", text: "Our breakdown service is available 24 hours a day, 7 days a week.", primary: { label: "Go to the breakdown service", href: "/en/services/breakdown-service" }, secondary: { label: "Book maintenance", href: "/en/contact" }, tone: "light" } },
      ] },
  },
  {
    key: "breakdown", template: "service", sortOrder: 12,
    nl: { title: "24/7 Storingsdienst", slug: "diensten/storingsdienst", status: "PUBLISHED", summary: "Dag en nacht technische hulp bij storingen.",
      seo: { title: "24/7 Storingsdienst zuurstofapparatuur | Fermeditech", description: "Storing aan uw zuurstofconcentrator? Bel de 24/7 storingsdienst van Fermeditech: 036 230 28 98. Ook zonder onderhoudscontract." },
      sections: [
        { type: "emergency", data: { title: "Storing? Bel ons direct, 24/7", text: "Onze storingsdienst is dag en nacht bereikbaar, ook voor klanten zonder onderhoudscontract.", medicalNotice: EMERGENCY_NL } },
        { type: "richText", data: { title: "Wat wij voor u doen", html: "<ul><li>Technische hulp bij storingen aan zuurstofapparatuur, ook buiten kantoortijden, in het weekend en op feestdagen.</li><li>Installatie op locatie en instructie aan de gebruiker.</li><li>Vervangende zuurstofconcentratoren op voorraad.</li></ul><p>De storingsdienst is bedoeld voor technische problemen met apparatuur. Medische vragen bespreekt u met uw arts of zorgverlener.</p>" } },
      ] },
    en: { title: "24/7 Breakdown service", slug: "services/breakdown-service", status: "PUBLISHED", summary: "",
      seo: { title: "24/7 Oxygen equipment breakdown service | Fermeditech", description: "Oxygen concentrator not working? Call the Fermeditech 24/7 breakdown service: +31 36 230 28 98. Also without a maintenance contract." },
      sections: [
        { type: "emergency", data: { title: "Equipment failure? Call us now, 24/7", text: "Our breakdown service is available day and night, also for customers without a maintenance contract.", medicalNotice: EMERGENCY_EN } },
        { type: "richText", data: { title: "How we help", html: "<ul><li>Technical help with oxygen equipment failures, also outside office hours, at weekends and on public holidays.</li><li>On-site installation and user instruction.</li><li>Replacement oxygen concentrators kept in stock.</li></ul><p>The breakdown service is for technical equipment problems. Please discuss medical questions with your doctor or care provider.</p>" } },
      ] },
  },
  {
    key: "sales", template: "service", sortOrder: 13,
    nl: { title: "Verkoop en verhuur", slug: "diensten/verkoop-en-verhuur", status: "PUBLISHED", summary: "Mobiele en stationaire zuurstofconcentratoren kopen of huren.",
      seo: { title: "Zuurstofconcentrator kopen of huren | Fermeditech", description: "Verkoop en verhuur van mobiele en stationaire zuurstofconcentratoren. Diverse modellen beschikbaar; voorwaarden op aanvraag." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>Fermeditech verkoopt en verhuurt mobiele en stationaire zuurstofconcentratoren. Er zijn diverse modellen beschikbaar. Prijzen en voorwaarden ontvangt u op aanvraag.</p><h2>Welk apparaat past bij u?</h2><p>Zuurstofconcentratoren werken met <strong>continue flow</strong> (een constante stroom zuurstof) of <strong>pulse flow</strong> (zuurstof bij elke inademing). Welke instelling en welk apparaat voor u geschikt zijn, bepaalt uw arts of zorgverlener. Wij adviseren u graag over de apparaten die daarbij passen.</p>" } },
        contactCta("nl"),
      ] },
    en: { title: "Sales and rental", slug: "services/sales-and-rental", status: "PUBLISHED", summary: "",
      seo: { title: "Buy or rent an oxygen concentrator | Fermeditech", description: "Sales and rental of portable and stationary oxygen concentrators. Various models available; terms on request." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>Fermeditech sells and rents portable and stationary oxygen concentrators. Various models are available. Prices and terms are available on request.</p><h2>Which device suits you?</h2><p>Oxygen concentrators work with <strong>continuous flow</strong> (a constant stream of oxygen) or <strong>pulse flow</strong> (oxygen with every breath). Your doctor or care provider decides which setting and device are right for you. We are happy to advise on the devices that match.</p>" } },
        contactCta("en"),
      ] },
  },
  {
    key: "training", template: "service", sortOrder: 14,
    nl: { title: "Trainingen", slug: "diensten/trainingen", status: "PUBLISHED", summary: "Praktijktrainingen op locatie over zuurstofconcentratoren.",
      seo: { title: "Trainingen zuurstofconcentratoren voor zorgprofessionals | Fermeditech", description: "Praktijkgerichte trainingen op locatie voor zorgorganisaties, ziekenhuizen en thuiszorgmedewerkers over het veilig gebruik van zuurstofconcentratoren." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>Fermeditech verzorgt praktijkgerichte trainingen op locatie voor zorgorganisaties, ziekenhuizen en medewerkers in de thuiszorg.</p><h2>Wat kunt u verwachten?</h2><ul><li>Basiskennis van zuurstoftherapie en veiligheid van de apparatuur</li><li>Herkennen van alarmen</li><li>Correct aansluiten en instellen van de apparatuur</li><li>Dagelijkse controles en onderhoudsroutines</li><li>Omgaan met storingen en noodsituaties</li><li>Veiligheidsprocedures</li><li>Documentatie en logboekbeheer</li><li>Hygiëne en infectiepreventie</li></ul><h2>Afronding</h2><p>De training wordt afgesloten met een praktijktoets en persoonlijke feedback. Voor nieuwe medewerkers is een herhaaltraining mogelijk.</p>" } },
        { type: "cta", data: { title: "Training aanvragen voor uw organisatie?", text: "Vertel ons wat uw team nodig heeft.", primary: { label: "Neem contact op", href: "/nl/contact" }, secondary: null, tone: "light" } },
      ] },
    en: { title: "Training", slug: "services/training", status: "PUBLISHED", summary: "",
      seo: { title: "Oxygen concentrator training for healthcare professionals | Fermeditech", description: "Practical on-site training for care organisations, hospitals and home-care staff on the safe use of oxygen concentrators." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>Fermeditech provides practical on-site training for care organisations, hospitals and home-care staff.</p><h2>What to expect</h2><ul><li>Basics of oxygen therapy and equipment safety</li><li>Recognising alarms</li><li>Connecting and setting up equipment correctly</li><li>Daily checks and maintenance routines</li><li>Handling faults and emergencies</li><li>Safety procedures</li><li>Documentation and logbook management</li><li>Hygiene and infection prevention</li></ul><h2>Completion</h2><p>The training ends with a practical test and personal feedback. Refresher training is available for new staff.</p>" } },
        { type: "cta", data: { title: "Request training for your organisation?", text: "Tell us what your team needs.", primary: { label: "Contact us", href: "/en/contact" }, secondary: null, tone: "light" } },
      ] },
  },
  {
    key: "advice", template: "service", sortOrder: 15,
    nl: { title: "Advies op maat", slug: "diensten/advies-op-maat", status: "PUBLISHED", summary: "",
      seo: { title: "Advies op maat | Fermeditech", description: "Advies over zuurstofconcentratoren: welk apparaat past, kopen of huren, op reis met zuurstof en onderhoud." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>De juiste zuurstofapparatuur kiezen, of meer halen uit de apparatuur die u al gebruikt, is niet altijd eenvoudig. Fermeditech adviseert patiënten, mantelzorgers en zorgorganisaties over zuurstofconcentratoren: welk apparaat past, hoe u het veilig gebruikt en hoe het betrouwbaar blijft werken.</p><h2>Waarover wij adviseren</h2><ul><li><strong>Een apparaat kiezen</strong>: stationair of mobiel, continue flow of pulse flow, en welke modellen passen bij het voorschrift van uw arts of zorgverlener.</li><li><strong>Kopen of huren</strong>: wat past bij uw situatie, voor korte of lange tijd.</li><li><strong>Op reis met zuurstof</strong>: levering op uw vakantieadres en wat u vooraf moet regelen.</li><li><strong>Onderhoud en betrouwbaarheid</strong>: onderhoudsintervallen, preventief onderhoud en wat u doet bij een storing.</li><li><strong>Voor zorgorganisaties</strong>: beheer van uw apparaten, veilige werkafspraken en training voor uw medewerkers.</li></ul><h2>Zo werkt het</h2><ol><li>Vertel ons via het formulier hieronder kort waarover u advies wilt.</li><li>Een specialist neemt contact met u op, meestal binnen één werkdag.</li><li>U krijgt helder advies en bepaalt zelf de volgende stap.</li></ol><p>Uw arts of zorgverlener bepaalt uw zuurstofvoorschrift; wij adviseren over de apparatuur die daarbij past.</p>" } },
      ] },
    en: { title: "Tailored advice", slug: "services/tailored-advice", status: "PUBLISHED", summary: "",
      seo: { title: "Tailored advice | Fermeditech", description: "Advice on oxygen concentrators: which device fits, buying or renting, travelling with oxygen and maintenance." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>Choosing the right oxygen equipment, or getting the most out of the equipment you already use, is not always simple. Fermeditech advises patients, carers and healthcare organisations on oxygen concentrators: which device fits, how to use it safely and how to keep it working reliably.</p><h2>What we can advise on</h2><ul><li><strong>Choosing a device</strong>: stationary or portable, continuous or pulse flow, and which models suit the prescription from your doctor or care provider.</li><li><strong>Buying or renting</strong>: what fits your situation, for a short period or for the long term.</li><li><strong>Travelling with oxygen</strong>: delivery at your holiday address and what to arrange before you travel.</li><li><strong>Maintenance and reliability</strong>: service intervals, preventive maintenance and what to do when a device fails.</li><li><strong>For care organisations</strong>: managing your devices, safe working agreements and training for your staff.</li></ul><h2>How it works</h2><ol><li>Tell us briefly what you would like advice on, using the form below.</li><li>A specialist contacts you, usually within one working day.</li><li>You get clear advice and decide on the next step yourself.</li></ol><p>Your doctor or care provider decides on your oxygen prescription; we advise on the equipment that fits it.</p>" } },
      ] },
  },
  {
    key: "holiday", template: "service", sortOrder: 20,
    nl: { title: "Vakantielevering", slug: "vakantielevering", status: "PUBLISHED", summary: "Met zuurstof op vakantie, zonder zorgen.",
      seo: { title: "Vakantielevering zuurstofapparatuur | Fermeditech", description: "Zuurstofapparatuur huren voor uw vakantie. Levering door heel Nederland inclusief de Waddeneilanden; reizen naar het buitenland op aanvraag." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>Gaat u op vakantie en heeft u zuurstof nodig? Fermeditech levert zuurstofapparatuur in huur op uw vakantieadres.</p><h2>In Nederland</h2><p>Wij leveren door heel Nederland, inclusief de Waddeneilanden.</p><h2>Naar het buitenland</h2><p>Reist u naar het buitenland? Overleg vooraf met uw arts en neem tijdig contact met ons op. Wij adviseren u over het product dat past bij uw reis. Wij raden aan uw vakantie <strong>2 tot 4 weken van tevoren</strong> te plannen. Levering in het buitenland is op aanvraag en hangt af van uw bestemming.</p><h2>Douaneverklaring</h2><p>Bij gehuurde apparatuur ontvangt u per e-mail een douaneverklaring voor uw reis.</p>" } },
        { type: "cta", data: { title: "Vakantielevering aanvragen", text: "Bel of mail ons met uw reisgegevens: 036 230 28 98 of ots@fermeditech.nl.", primary: { label: "Bel 036 230 28 98", href: "tel:+31362302898" }, secondary: { label: "E-mail ons", href: "mailto:ots@fermeditech.nl" }, tone: "primary" } },
      ] },
    en: { title: "Holiday oxygen delivery", slug: "holiday-oxygen", status: "PUBLISHED", summary: "",
      seo: { title: "Holiday oxygen equipment delivery | Fermeditech", description: "Rent oxygen equipment for your holiday. Delivery throughout the Netherlands including the Wadden Islands; travel abroad on request." },
      sections: [
        { type: "richText", data: { title: "", html: "<p>Going on holiday and need oxygen? Fermeditech delivers rental oxygen equipment to your holiday address.</p><h2>In the Netherlands</h2><p>We deliver throughout the Netherlands, including the Wadden Islands.</p><h2>Travelling abroad</h2><p>Travelling abroad? Consult your doctor first and contact us in good time. We will advise you on the product that suits your trip. We recommend planning your holiday <strong>2 to 4 weeks in advance</strong>. Delivery abroad is on request and depends on your destination.</p><h2>Customs declaration</h2><p>With rented equipment you receive a customs declaration for your trip by email.</p>" } },
        { type: "cta", data: { title: "Request holiday delivery", text: "Call or email us with your travel details: +31 36 230 28 98 or ots@fermeditech.nl.", primary: { label: "Call +31 36 230 28 98", href: "tel:+31362302898" }, secondary: { label: "Email us", href: "mailto:ots@fermeditech.nl" }, tone: "primary" } },
      ] },
  },
  {
    key: "fitToFly", template: "medical", sortOrder: 21,
    nl: { title: "Fit to Fly", slug: "fit-to-fly", status: "IN_REVIEW", summary: "Vliegen met een draagbare zuurstofconcentrator.",
      seo: { title: "Fit to Fly: vliegen met zuurstof | Fermeditech", description: "Waar moet u op letten als u vliegt met een eigen draagbare zuurstofconcentrator?" },
      sections: [{ type: "richText", data: { title: "", html: "<p>Wilt u vliegen met een eigen draagbare zuurstofconcentrator? Luchtvaartmaatschappijen stellen daar eisen aan. Controleer altijd de actuele voorwaarden van uw luchtvaartmaatschappij.</p><h2>Veelgestelde eisen</h2><ul><li>Het apparaat is FAA-goedgekeurd (sticker op het apparaat).</li><li>Maximale afmetingen 40 × 30 × 20 cm en maximaal 10 kg.</li><li>Accu's van maximaal 100 Wh, met voldoende capaciteit voor ten minste 1,5 keer de vluchtduur.</li><li>Een Engelstalige medische verklaring (Fit to Fly-verklaring), afgegeven door uw arts, niet ouder dan 7 dagen vóór de heenvlucht.</li></ul><p>Fermeditech geeft geen medische verklaringen af. De Fit to Fly-verklaring wordt opgesteld door uw arts.</p>" } }] },
    en: { title: "Fit to Fly", slug: "fit-to-fly", status: "IN_REVIEW", summary: "Flying with a portable oxygen concentrator.",
      seo: { title: "Fit to Fly: flying with oxygen | Fermeditech", description: "What to check when flying with your own portable oxygen concentrator." },
      sections: [{ type: "richText", data: { title: "", html: "<p>Want to fly with your own portable oxygen concentrator? Airlines have requirements for this. Always check your airline's current conditions.</p><h2>Common requirements</h2><ul><li>The device is FAA-approved (sticker on the device).</li><li>Maximum dimensions 40 × 30 × 20 cm and a maximum of 10 kg.</li><li>Batteries of at most 100 Wh, with enough capacity for at least 1.5 times the flight duration.</li><li>An English-language medical statement (Fit to Fly declaration) issued by your doctor no more than 7 days before your outbound flight.</li></ul><p>Fermeditech does not issue medical declarations. The Fit to Fly declaration is written by your doctor.</p>" } }] },
  },
  {
    key: "certificates", template: "default", sortOrder: 22,
    nl: { title: "Certificaten", slug: "certificaten", status: "PUBLISHED", summary: "Vakmanschap volgens de eisen van de fabrikant.",
      seo: { title: "Certificaten | Fermeditech", description: "Alle technische medewerkers van Fermeditech zijn gecertificeerd en getraind door fabrikanten." },
      sections: [{ type: "richText", data: { title: "", html: "<p>Alle technische medewerkers van Fermeditech zijn gecertificeerd en hebben trainingen van de fabrikanten gevolgd. Daardoor voeren wij onderhoud uit volgens de eisen van de fabrikant.</p>" } }, { type: "certificates", data: { title: "Onze certificaten", intro: "" } }] },
    en: { title: "Certificates", slug: "certificates", status: "PUBLISHED", summary: "",
      seo: { title: "Certificates | Fermeditech", description: "All Fermeditech technical staff are certified and trained by manufacturers." },
      sections: [{ type: "certificates", data: { title: "", intro: "" } }] },
  },
  {
    key: "mdr", template: "medical", sortOrder: 23,
    nl: { title: "MDR-regelgeving", slug: "mdr-regelgeving", status: "IN_REVIEW", summary: "Onderhoud en reparatie volgens de Europese MDR.",
      seo: { title: "MDR-regelgeving | Fermeditech", description: "Hoe Fermeditech werkt volgens de Europese verordening medische hulpmiddelen (MDR, EU 2017/745)." },
      sections: [{ type: "richText", data: { title: "", html: "<p>Alle reparaties, onderhoud en revisies van medische hulpmiddelen voert Fermeditech uit volgens de Europese verordening medische hulpmiddelen (MDR, EU 2017/745), met uitsluitend originele onderdelen (OEM).</p><h2>Wanneer is de MDR van toepassing?</h2><p>Bij het in de handel brengen van hulpmiddelen, bij ingrijpende wijzigingen en bij reparaties die verder gaan dan standaardonderhoud.</p><h2>Wanneer niet?</h2><p>Bij routineonderhoud of reparaties met originele onderdelen volgens de instructies van de fabrikant, en bij reparaties buiten de garantie volgens de servicehandleiding.</p><p>Let op: wie onderdelen van een ander merk plaatst of het apparaat ingrijpend wijzigt, kan wettelijk als fabrikant worden gezien.</p>" } }] },
    en: { title: "Medical Device Regulation", slug: "medical-device-regulation", status: "IN_REVIEW", summary: "Maintenance and repair under the EU MDR.",
      seo: { title: "Medical Device Regulation (MDR) | Fermeditech", description: "How Fermeditech works in line with the EU Medical Device Regulation (MDR, EU 2017/745)." },
      sections: [{ type: "richText", data: { title: "", html: "<p>Fermeditech carries out all repairs, maintenance and refurbishment of medical devices in line with the EU Medical Device Regulation (MDR, EU 2017/745), using only original (OEM) parts.</p><h2>When does the MDR apply?</h2><p>When devices are placed on the market, when they are significantly modified, and for repairs that go beyond standard maintenance.</p><h2>When does it not?</h2><p>For routine maintenance or repairs with original parts following the manufacturer's instructions, and for out-of-warranty repairs following the service manual.</p><p>Please note: fitting parts from another brand or significantly modifying a device can make you the legal manufacturer.</p>" } }] },
  },
  {
    key: "support", template: "default", sortOrder: 24,
    nl: { title: "Ondersteuning", slug: "ondersteuning", status: "DRAFT", summary: "", seo: { title: "Ondersteuning | Fermeditech", description: "" }, sections: [] },
    en: { title: "Support", slug: "support", status: "DRAFT", summary: "", seo: { title: "Support | Fermeditech", description: "" }, sections: [] },
  },
  {
    key: "sports", template: "medical", sortOrder: 25,
    nl: { title: "Sport en welzijn", slug: "sport-en-welzijn", status: "DRAFT", summary: "", seo: { title: "Sport en welzijn | Fermeditech", description: "" }, sections: [] },
    en: { title: "Sports and wellness", slug: "sports-and-wellness", status: "DRAFT", summary: "", seo: { title: "Sports and wellness | Fermeditech", description: "" }, sections: [] },
  },
  {
    key: "about", template: "default", sortOrder: 5,
    nl: { title: "Over ons", slug: "over-ons", status: "DRAFT", summary: "", seo: { title: "Over Fermeditech", description: "" }, sections: [] },
    en: { title: "About us", slug: "about-us", status: "DRAFT", summary: "", seo: { title: "About Fermeditech", description: "" }, sections: [] },
  },
  {
    key: "contact", systemKey: "contact", template: "default", sortOrder: 30,
    nl: { title: "Contact", slug: "contact", status: "PUBLISHED", summary: "",
      seo: { title: "Contact | Fermeditech", description: "Neem contact op met Fermeditech in Almere. Klantenservice 036 230 28 66, 24/7 storingsdienst 036 230 28 98." },
      sections: [
        { type: "contactInfo", data: { title: "", showEmergency: true, showHours: true } },
        { type: "richText", data: { title: "Klantenservice", html: "<p>Heeft u een vraag over onze producten of diensten? Bel of mail onze klantenservice. Bij een storing aan uw apparatuur kunt u ons 24/7 bereiken via de storingsdienst.</p>" } },
      ] },
    en: { title: "Contact", slug: "contact", status: "PUBLISHED", summary: "",
      seo: { title: "Contact | Fermeditech", description: "Contact Fermeditech in Almere, the Netherlands. Customer service +31 36 230 28 66, 24/7 breakdown service +31 36 230 28 98." },
      sections: [
        { type: "contactInfo", data: { title: "", showEmergency: true, showHours: true } },
        { type: "richText", data: { title: "Customer service", html: "<p>Do you have a question about our products or services? Call or email our customer service team. If your equipment fails, our breakdown service is available 24/7.</p>" } },
      ] },
  },
  ...(["terms", "privacy", "cookies"] as const).map((key, i): PageSeed => {
    const t = {
      terms: { nl: ["Algemene voorwaarden", "algemene-voorwaarden"], en: ["Terms and conditions", "terms-and-conditions"] },
      privacy: { nl: ["Privacybeleid", "privacybeleid"], en: ["Privacy policy", "privacy-policy"] },
      cookies: { nl: ["Cookiebeleid", "cookiebeleid"], en: ["Cookie policy", "cookie-policy"] },
    }[key];
    // The privacy page tells visitors how to exercise their rights: by e-mail (there is no request form, D53).
    const rights = key !== "privacy" ? null : {
      nl: { type: "richText", data: { title: "Uw rechten uitoefenen", html: "<p>U kunt ons vragen om inzage, correctie, verwijdering of overdracht van uw gegevens, of bezwaar maken. Wij reageren binnen een maand. Stuur uw verzoek per e-mail naar <a href=\"mailto:info@fermeditech.nl\">info@fermeditech.nl</a>.</p>" } },
      en: { type: "richText", data: { title: "Exercise your rights", html: "<p>You can ask us for access, correction, erasure or transfer of your data, or object to processing. We respond within one month. Send your request by e-mail to <a href=\"mailto:info@fermeditech.nl\">info@fermeditech.nl</a>.</p>" } },
    };
    return {
      key, template: "legal", sortOrder: 40 + i,
      nl: { title: t.nl[0]!, slug: t.nl[1]!, status: "DRAFT", seo: { title: `${t.nl[0]} | Fermeditech`, description: "" }, sections: rights ? [rights.nl] : [] },
      en: { title: t.en[0]!, slug: t.en[1]!, status: "DRAFT", seo: { title: `${t.en[0]} | Fermeditech`, description: "" }, sections: rights ? [rights.en] : [] },
    };
  }),
];

/** Header and footer menus; items pointing to pages that are not live are hidden automatically. */
export const MENUS: { key: string; name: string; items: { page?: string; group?: { nl: string; en: string }; children?: string[] }[] }[] = [
  { key: "header", name: "Header navigation", items: [
    { page: "home" }, { page: "about" },
    { group: { nl: "Onze diensten", en: "Our services" }, children: ["maintenance", "breakdown", "sales", "training", "advice", "holiday"] },
    { page: "holiday" }, { page: "contact" },
  ] },
  { key: "footer_services", name: "Footer: services", items: [{ page: "maintenance" }, { page: "holiday" }, { page: "breakdown" }, { page: "sales" }, { page: "training" }, { page: "advice" }] },
  { key: "footer_resources", name: "Footer: resources", items: [{ page: "fitToFly" }, { page: "certificates" }, { page: "mdr" }, { page: "support" }, { page: "sports" }] },
  { key: "footer_company", name: "Footer: company", items: [{ page: "about" }, { page: "services" }, { page: "contact" }] },
  { key: "footer_legal", name: "Footer: legal", items: [{ page: "terms" }, { page: "privacy" }, { page: "cookies" }] },
  { key: "utility", name: "Utility bar links", items: [] },
];
