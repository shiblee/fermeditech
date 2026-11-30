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
