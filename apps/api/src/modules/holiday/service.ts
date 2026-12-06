// Holiday oxygen delivery (spec §13).
// Health-related data (equipment need, flow rate) is special-category data: it is only stored with
// explicit consent (art. 9(2)(a) GDPR), kept to a minimum and given a retention date.
import { prisma } from "../../core/db.js";
import { queueEmail } from "../../core/mail.js";
import { getSettingsMap } from "../settings/service.js";

export const RETENTION_DAYS_AFTER_TRAVEL = 365;

export const EQUIPMENT_TYPES = ["STATIONARY_CONCENTRATOR", "PORTABLE_CONCENTRATOR", "CYLINDERS", "LIQUID_OXYGEN", "OTHER"] as const;
export const ACCOMMODATION_TYPES = ["HOTEL", "HOLIDAY_HOME", "CAMPSITE", "CRUISE", "FAMILY", "OTHER"] as const;

/** Status names the sender sees in e-mails. The first seven are the current statuses; the others appear in older history. */
export const HOLIDAY_STATUS: Record<string, { nl: string; en: string }> = {
  SUBMITTED: { nl: "Aanvraag ontvangen", en: "Request received" },
  UNDER_REVIEW: { nl: "Wordt beoordeeld", en: "Being reviewed" },
  SCHEDULED: { nl: "Ingepland", en: "Scheduled" },
  IN_PROGRESS: { nl: "In behandeling", en: "In progress" },
  CLOSED: { nl: "Gesloten", en: "Closed" },
  REQUIREMENTS_REVIEW: { nl: "Wordt beoordeeld", en: "Being reviewed" },
  AVAILABILITY_CONFIRMED: { nl: "Levering mogelijk", en: "Delivery possible" },
  QUOTATION: { nl: "Offerte verstuurd", en: "Quotation sent" },
  ACCEPTED: { nl: "Offerte geaccepteerd", en: "Quotation accepted" },
  EQUIPMENT_RESERVED: { nl: "Apparatuur gereserveerd", en: "Equipment reserved" },
  DELIVERY_SCHEDULED: { nl: "Levering ingepland", en: "Delivery scheduled" },
  DELIVERED: { nl: "Geleverd", en: "Delivered" },
  COLLECTION: { nl: "Ophalen ingepland", en: "Collection planned" },
  COMPLETED: { nl: "Afgerond", en: "Completed" },
  DECLINED: { nl: "Niet mogelijk", en: "Not possible" },
  CANCELLED: { nl: "Geannuleerd", en: "Cancelled" },
};

/** Destination coverage: a region-specific entry wins over the country entry. Missing (or no country given) = not covered. */
export async function coverage(country: string | null, region?: string | null) {
  if (!country) return { destination: null, covered: false, leadTimeDays: null };
  const rows = await prisma.serviceDestination.findMany({ where: { country: country.toUpperCase() } });
  const d = (region ? rows.find((r) => r.region?.toLowerCase() === region.toLowerCase()) : undefined) ?? rows.find((r) => !r.region) ?? null;
  return { destination: d, covered: Boolean(d?.isCovered), leadTimeDays: d?.leadTimeDays ?? null };
}

export async function notifyHoliday(h: { id: string; reference: string; contactName: string; contactEmail: string; locale: string; destinationCity: string; destinationCountry: string | null; travelFrom: Date; travelTo: Date }, template: "holiday.received" | "holiday.update", status: string, note: string, key: string) {
  const c = { email: h.contactEmail, name: h.contactName, locale: h.locale };
  const lang = c.locale === "en" ? "en" : "nl";
  const fmt = (d: Date) => d.toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const country = h.destinationCountry ? new Intl.DisplayNames([lang], { type: "region" }).of(h.destinationCountry) ?? h.destinationCountry : "";
  const holidayPhone = (await getSettingsMap(["business.contact"]))["business.contact"]?.holidayPhone ?? "";
  await queueEmail({
    to: c.email, templateKey: template, locale: lang, relatedType: "holiday", relatedId: h.id, idempotencyKey: key,
    vars: {
      name: c.name, reference: h.reference, destination: [h.destinationCity, country].filter(Boolean).join(", ") || (lang === "en" ? "to be confirmed" : "nog te bevestigen"), period: `${fmt(h.travelFrom)} – ${fmt(h.travelTo)}`,
      statusLabel: (HOLIDAY_STATUS[status] ?? { nl: status, en: status })[lang], note, holidayPhone,
    },
  });
}
