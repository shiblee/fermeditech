// Phase 5: service request forms on the maintenance and breakdown pages (added once; editors can move or remove them).
import { addSection } from "./catalogue.js";

export async function seedServiceForms() {
  await addSection({ nlSlug: "diensten/onderhoud-en-reparatie" }, "serviceRequestForm", "supportedEquipment", {
    nl: { title: "Onderhoud of reparatie aanvragen", intro: "", defaultType: "MAINTENANCE", showTypeChoice: true },
    en: { title: "Request maintenance or repair", intro: "", defaultType: "MAINTENANCE", showTypeChoice: true },
  });
  await addSection({ nlSlug: "diensten/storingsdienst" }, "serviceRequestForm", "emergency", {
    nl: { title: "Storing melden", intro: "Geen direct gevaar, maar werkt uw apparaat niet goed? Meld de storing hier; wij nemen dezelfde dag contact met u op.", defaultType: "BREAKDOWN", showTypeChoice: false },
    en: { title: "Report a breakdown", intro: "", defaultType: "BREAKDOWN", showTypeChoice: false },
  });
}

export async function seedHolidayForm() {
  await addSection({ nlSlug: "vakantielevering" }, "holidayRequestForm", "richText", {
    nl: { title: "Vakantielevering aanvragen", intro: "" },
    en: { title: "Request holiday delivery", intro: "" },
  });
}

/** Stable keys so the website can link to the service form and the consultation form wherever they live. */
export async function seedServiceSystemKeys() {
  const { prisma } = await import("../../src/core/db.js");
  for (const [slug, key] of [["diensten/onderhoud-en-reparatie", "service"], ["diensten/storingsdienst", "breakdown"], ["diensten/advies-op-maat", "consultation"]] as const) {
    const t = await prisma.pageTranslation.findUnique({ where: { locale_slug: { locale: "nl", slug } }, include: { page: true } });
    if (t && !t.page.systemKey && !(await prisma.page.findUnique({ where: { systemKey: key } }))) await prisma.page.update({ where: { id: t.pageId }, data: { systemKey: key } });
  }
  // Consultation requests (spec §16): an inquiry form of type CONSULTATION on the advice page.
  await addSection({ nlSlug: "diensten/advies-op-maat" }, "contactForm", "richText", {
    nl: { title: "Vraag advies aan", intro: "", inquiryType: "CONSULTATION" },
    en: { title: "Request advice", intro: "", inquiryType: "CONSULTATION" },
  });
}


