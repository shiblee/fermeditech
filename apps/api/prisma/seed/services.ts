// Phase 5: service request forms on the maintenance and breakdown pages (added once; editors can move or remove them).
import { addSection } from "./catalogue.js";

export async function seedServiceForms() {
  await addSection({ nlSlug: "diensten/onderhoud-en-reparatie" }, "serviceRequestForm", "supportedEquipment", {
    nl: { title: "Onderhoud of reparatie aanvragen", intro: "Vul het formulier in. Wij nemen contact met u op om een afspraak te plannen, bij u thuis of op locatie.", defaultType: "MAINTENANCE", showTypeChoice: true },
    en: { title: "Request maintenance or repair", intro: "Fill in the form and we will contact you to plan an appointment, at your home or on site.", defaultType: "MAINTENANCE", showTypeChoice: true },
  });
  await addSection({ nlSlug: "diensten/storingsdienst" }, "serviceRequestForm", "emergency", {
    nl: { title: "Storing melden", intro: "Geen direct gevaar, maar werkt uw apparaat niet goed? Meld de storing hier; wij nemen dezelfde dag contact met u op.", defaultType: "BREAKDOWN", showTypeChoice: false },
    en: { title: "Report a breakdown", intro: "No immediate danger, but your device is not working properly? Report it here and we will contact you the same day.", defaultType: "BREAKDOWN", showTypeChoice: false },
  });
}

export async function seedHolidayForm() {
  await addSection({ nlSlug: "vakantielevering" }, "holidayRequestForm", "richText", {
    nl: { title: "Vakantielevering aanvragen", intro: "Vraag in vijf korte stappen zuurstof aan op uw vakantieadres. U ontvangt direct een bevestiging en daarna een offerte." },
    en: { title: "Request holiday delivery", intro: "Request oxygen at your holiday address in five short steps. You receive a confirmation straight away and then a quotation." },
  });
}

export async function seedTrainingCatalogue() {
  await addSection({ nlSlug: "diensten/trainingen" }, "trainingCatalogue", "richText", {
    nl: { title: "Trainingen en data", intro: "Schrijf u of uw team direct in voor een training, of vraag een training op uw eigen locatie aan." },
    en: { title: "Courses and dates", intro: "Book yourself or your team on a course, or request a training at your own location." },
  });
}

/** Stable keys so the website can link to the service form and the consultation form wherever they live. */
export async function seedServiceSystemKeys() {
  const { prisma } = await import("../../src/core/db.js");
  for (const [slug, key] of [["diensten/onderhoud-en-reparatie", "service"], ["diensten/storingsdienst", "breakdown"], ["diensten/advies-op-maat", "consultation"]] as const) {
    const t = await prisma.pageTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug } }, include: { page: true } });
    if (t && !t.page.systemKey && !(await prisma.page.findUnique({ where: { systemKey: key } }))) await prisma.page.update({ where: { id: t.pageId }, data: { systemKey: key } });
  }
  // Consultation requests (spec §16): an inquiry form of type CONSULTATION on the advice page (published once the client supplies copy, Q1).
  await addSection({ nlSlug: "diensten/advies-op-maat" }, "contactForm", "richText", {
    nl: { title: "Vraag advies aan", intro: "Vertel ons waar u advies over wilt; een specialist neemt contact met u op.", inquiryType: "CONSULTATION" },
    en: { title: "Request advice", intro: "Tell us what you would like advice on; a specialist will contact you.", inquiryType: "CONSULTATION" },
  });
}

/** Knowledge centre link in the footer (shown once articles are live). */
export async function seedBlogNavigation() {
  const { prisma } = await import("../../src/core/db.js");
  const resources = await prisma.menu.findUnique({ where: { key: "footer_resources" }, include: { items: true } });
  if (resources && !resources.items.some((i) => i.routeKey === "blog")) {
    await prisma.menuItem.create({ data: { menuId: resources.id, linkType: "ROUTE", routeKey: "blog", sortOrder: 1, translations: { create: [{ locale: "nl", label: "Kennisbank" }, { locale: "en", label: "Knowledge centre" }] } } });
  }
}

export async function seedPrivacyForm() {
  await addSection({ nlSlug: "privacybeleid" }, "privacyRequestForm", "richText", {
    nl: { title: "Uw rechten uitoefenen", intro: "U kunt ons vragen om inzage, correctie, verwijdering of overdracht van uw gegevens, of bezwaar maken. Wij reageren binnen een maand." },
    en: { title: "Exercise your rights", intro: "You can ask us for access, correction, erasure or transfer of your data, or object to processing. We respond within one month." },
  });
}
