// Holiday delivery destinations (open question Q6: the client confirms the real list and lead times).
// Only the Netherlands is marked as covered; everything else is handled case by case until confirmed.
import { prisma } from "../../src/core/db.js";

const DESTINATIONS = [
  { country: "NL", region: null, isCovered: true, leadTimeDays: 14, notes: { nl: "Levering in heel Nederland. Plan bij voorkeur 2 tot 4 weken vooruit.", en: "Delivery throughout the Netherlands. Please plan 2 to 4 weeks ahead." } },
  { country: "NL", region: "Waddeneilanden", isCovered: true, leadTimeDays: 21, notes: { nl: "Levering op de Waddeneilanden in overleg met de boot- en accommodatieplanning.", en: "Delivery to the Wadden Islands is arranged around ferry and accommodation times." } },
  { country: "BE", region: null, isCovered: false, leadTimeDays: 21, notes: { nl: "Op aanvraag, via een partner.", en: "On request, through a partner." } },
  { country: "DE", region: null, isCovered: false, leadTimeDays: 21, notes: { nl: "Op aanvraag, via een partner.", en: "On request, through a partner." } },
];

export async function seedDestinations() {
  if (await prisma.serviceDestination.count()) return; // edited in the admin afterwards
  for (const d of DESTINATIONS) await prisma.serviceDestination.create({ data: d });
}
