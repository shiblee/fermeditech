// Holiday oxygen delivery (spec §13) and travel documents (spec §14).
// Health-related data (equipment need, flow rate) is special-category data: it is only stored with
// explicit consent (art. 9(2)(a) GDPR), kept to a minimum and given a retention date.
import PDFDocument from "pdfkit";
import { prisma, type Tx } from "../../core/db.js";
import { env } from "../../core/env.js";
import { randomToken } from "../../core/crypto.js";
import { queueEmail } from "../../core/mail.js";
import { putObject } from "../../core/storage.js";
import { getSettingsMap } from "../settings/service.js";

export const RETENTION_DAYS_AFTER_TRAVEL = 365;
/** Equipment is reserved from 2 days before departure (delivery) until 3 days after return (collection). */
export const DELIVERY_BUFFER_DAYS = 2;
export const COLLECTION_BUFFER_DAYS = 3;
const DAY = 86_400_000;

export const EQUIPMENT_TYPES = ["STATIONARY_CONCENTRATOR", "PORTABLE_CONCENTRATOR", "CYLINDERS", "LIQUID_OXYGEN", "OTHER"] as const;
export const ACCOMMODATION_TYPES = ["HOTEL", "HOLIDAY_HOME", "CAMPSITE", "CRUISE", "FAMILY", "OTHER"] as const;

export const HOLIDAY_STATUS: Record<string, { nl: string; en: string }> = {
  SUBMITTED: { nl: "Aanvraag ontvangen", en: "Request received" },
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

export const holidayUrl = (id: string) => `${env.WEB_ORIGIN}/portal/holiday/${id}`;

/** Destination coverage: a region-specific entry wins over the country entry. Missing = not covered. */
export async function coverage(country: string, region?: string | null) {
  const rows = await prisma.serviceDestination.findMany({ where: { country: country.toUpperCase() } });
  const d = (region ? rows.find((r) => r.region?.toLowerCase() === region.toLowerCase()) : undefined) ?? rows.find((r) => !r.region) ?? null;
  return { destination: d, covered: Boolean(d?.isCovered), leadTimeDays: d?.leadTimeDays ?? null };
}

export function reservationWindow(travelFrom: Date, travelTo: Date) {
  return { startsAt: new Date(travelFrom.getTime() - DELIVERY_BUFFER_DAYS * DAY), endsAt: new Date(travelTo.getTime() + (COLLECTION_BUFFER_DAYS + 1) * DAY) };
}

async function contact(customerId: string) {
  const c = await prisma.customer.findUniqueOrThrow({ where: { id: customerId }, include: { user: { select: { id: true, firstName: true, locale: true, isActive: true, emailVerifiedAt: true } } } });
  return { email: c.email, name: c.name, firstName: c.user?.firstName ?? c.name.split(" ")[0] ?? c.name, locale: c.user?.locale ?? c.preferredLocale, userId: c.user?.isActive && c.user.emailVerifiedAt ? c.user.id : null };
}

export async function notifyHoliday(h: { id: string; reference: string; customerId: string; destinationCity: string; destinationCountry: string; travelFrom: Date; travelTo: Date }, template: "holiday.received" | "holiday.update", status: string, note: string, key: string) {
  const c = await contact(h.customerId);
  const lang = c.locale === "en" ? "en" : "nl";
  const fmt = (d: Date) => d.toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const country = new Intl.DisplayNames([lang === "en" ? "en" : "nl"], { type: "region" }).of(h.destinationCountry) ?? h.destinationCountry;
  const holidayPhone = (await getSettingsMap(["business.contact"]))["business.contact"]?.holidayPhone ?? "";
  if (c.userId && template === "holiday.update") await prisma.notification.create({ data: { userId: c.userId, kind: "holiday.update", payload: { holidayId: h.id, reference: h.reference, status, note } } });
  await queueEmail({
    to: c.email, templateKey: template, locale: lang, relatedType: "holiday", relatedId: h.id, idempotencyKey: key,
    vars: {
      firstName: c.firstName, reference: h.reference, destination: `${h.destinationCity}, ${country}`, period: `${fmt(h.travelFrom)} – ${fmt(h.travelTo)}`,
      statusLabel: (HOLIDAY_STATUS[status] ?? { nl: status, en: status })[lang], note, holidayPhone, actionUrl: c.userId ? holidayUrl(h.id) : "",
    },
  });
}

/** Keeps a holiday request in step with its quotation (sent → QUOTATION, accepted → ACCEPTED). */
export async function syncHoliday(tx: Tx, requestId: string, reference: string, event: "SENT" | "ACCEPTED" | "DECLINED", actorId: string | null) {
  const h = await tx.holidayRequest.findUnique({ where: { id: requestId } });
  if (!h) return;
  const to = event === "SENT" && h.status === "AVAILABILITY_CONFIRMED" ? "QUOTATION" : event === "ACCEPTED" && h.status === "QUOTATION" ? "ACCEPTED" : null;
  if (to) await tx.holidayRequest.update({ where: { id: h.id }, data: { status: to } });
  await tx.holidayStatusHistory.create({ data: { requestId: h.id, fromStatus: h.status, toStatus: to ?? h.status, note: `Quotation ${reference} ${event === "SENT" ? "sent" : event === "ACCEPTED" ? "accepted by the customer" : "declined by the customer"}`, isInternal: false, actorId } });
}

/* ───── Travel documents ───── */

const DOC = {
  CUSTOMS_DECLARATION: {
    en: { title: "Declaration — medical equipment for personal use", intro: "We hereby declare that the medical equipment listed below is supplied by {company} for the personal medical use of the traveller named below during the stated period, and will be returned to {company} at the end of the stay. The equipment is not for sale or commercial use.", },
    nl: { title: "Verklaring — medische hulpmiddelen voor persoonlijk gebruik", intro: "Hierbij verklaren wij dat de hieronder vermelde medische hulpmiddelen door {company} zijn geleverd voor persoonlijk medisch gebruik door de onderstaande reiziger gedurende de vermelde periode, en aan het einde van het verblijf aan {company} worden geretourneerd. De hulpmiddelen zijn niet bestemd voor verkoop of commercieel gebruik." },
  },
  EQUIPMENT_ID: {
    en: { title: "Equipment identification", intro: "Identification of the medical equipment supplied by {company} for this journey. Please keep this document with the equipment." },
    nl: { title: "Identificatie van de apparatuur", intro: "Identificatie van de medische hulpmiddelen die {company} voor deze reis heeft geleverd. Bewaar dit document bij de apparatuur." },
  },
} as const;
const L = {
  en: { traveller: "Traveller", destination: "Destination", period: "Period", reference: "Reference", equipment: "Equipment", manufacturer: "Manufacturer", model: "Model", serial: "Serial number", issued: "Issued", contact: "24/7 contact", signature: "On behalf of" },
  nl: { traveller: "Reiziger", destination: "Bestemming", period: "Periode", reference: "Referentie", equipment: "Apparatuur", manufacturer: "Fabrikant", model: "Model", serial: "Serienummer", issued: "Afgegeven", contact: "24/7 contact", signature: "Namens" },
};

/** Generates a travel document from verified data: the reserved units' product, manufacturer and serial. */
export async function generateTravelDocument(requestId: string, kind: "CUSTOMS_DECLARATION" | "EQUIPMENT_ID", locale: "nl" | "en", actorId: string) {
  const h = await prisma.holidayRequest.findUniqueOrThrow({ where: { id: requestId }, include: { customer: true } });
  const reservations = await prisma.equipmentReservation.findMany({ where: { sourceType: "HOLIDAY", sourceId: requestId, releasedAt: null }, include: { unit: { include: { product: { include: { manufacturer: true, translations: true } } } } } });
  if (!reservations.length) throw new Error("NO_EQUIPMENT");
  const settings = await getSettingsMap(["general.company", "general.address", "business.contact", "branding.colors"]);
  const company = settings["general.company"] ?? {};
  const address = settings["general.address"] ?? {};
  const contactS = settings["business.contact"] ?? {};
  const navy = settings["branding.colors"]?.navy ?? "#0A2A3F";
  const t = L[locale];
  const d = DOC[kind][locale];
  const name = company.legalName || company.name || "Fermeditech";
  const day = (x: Date) => x.toLocaleDateString(locale === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const country = new Intl.DisplayNames([locale], { type: "region" }).of(h.destinationCountry) ?? h.destinationCountry;

  const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: d.title, Author: name } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
  doc.rect(0, 0, doc.page.width, 80).fill(navy);
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(20).text(company.name || "Fermeditech", 56, 26);
  doc.font("Helvetica").fontSize(9).text([name, address.street, `${address.postalCode ?? ""} ${address.city ?? ""}`.trim(), address.country === "NL" ? "Netherlands" : address.country].filter(Boolean).join(" · "), 56, 52);
  doc.fillColor(navy).font("Helvetica-Bold").fontSize(16).text(d.title, 56, 110);
  doc.moveDown(0.8).fillColor("#222222").font("Helvetica").fontSize(10.5).text(d.intro.replaceAll("{company}", name), { width: 480, lineGap: 2 });
  doc.moveDown(1);
  const row = (k: string, v: string) => { const y = doc.y; doc.font("Helvetica-Bold").text(k, 56, y, { width: 130 }); doc.font("Helvetica").text(v, 190, y, { width: 350 }); doc.moveDown(0.4); };
  row(t.traveller, h.customer.name);
  row(t.destination, `${h.destinationCity}, ${country}`);
  row(t.period, `${day(h.travelFrom)} – ${day(h.travelTo)}`);
  row(t.reference, h.reference);
  doc.moveDown(0.8).font("Helvetica-Bold").fontSize(12).fillColor(navy).text(t.equipment, 56);
  doc.moveDown(0.4).fontSize(9.5).fillColor("#222222");
  const top = doc.y;
  doc.rect(56, top, 483, 18).fill("#EEF3F7").fillColor(navy).font("Helvetica-Bold");
  doc.text(t.manufacturer, 62, top + 5, { width: 120 }); doc.text(t.model, 185, top + 5, { width: 200 }); doc.text(t.serial, 390, top + 5, { width: 145 });
  let y = top + 24;
  doc.font("Helvetica").fillColor("#222222");
  for (const r of reservations) {
    const p = r.unit.product;
    const model = (p.translations.find((x) => x.locale === locale) ?? p.translations[0])?.name ?? "";
    doc.text(p.manufacturer.name, 62, y, { width: 120 }); doc.text(`${model}${p.modelNumber ? ` (${p.modelNumber})` : ""}`, 185, y, { width: 200 }); doc.text(r.unit.serialNumber, 390, y, { width: 145 });
    y += 18;
  }
  doc.y = y + 20;
  doc.font("Helvetica").fontSize(10).text(`${t.issued}: ${day(new Date())}`, 56);
  doc.moveDown(0.3).text(`${t.contact}: ${contactS.holidayPhone || contactS.emergencyPhone || ""}${contactS.holidayEmail ? ` · ${contactS.holidayEmail}` : ""}`);
  doc.moveDown(2).font("Helvetica-Bold").text(`${t.signature} ${name}`);
  doc.end();
  const pdf = await done;
  const key = `travel-${h.reference}-${kind.toLowerCase()}-${randomToken(8)}.pdf`;
  await putObject("PRIVATE", key, pdf);
  return prisma.travelDocument.create({ data: { requestId, kind, fileKey: key, locale, generated: true, createdBy: actorId } });
}
