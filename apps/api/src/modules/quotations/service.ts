// Quotations (spec §12): EUR, per-line VAT and discount, approval, PDF, customer acceptance.
// All amounts are integer cents; VAT is rounded per line (half up), as on most Dutch invoices.
import { readFile } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import { computeTotals, lineNet } from "@fermeditech/shared";
import { prisma, type Tx } from "../../core/db.js";
import { env } from "../../core/env.js";
import { randomToken } from "../../core/crypto.js";
import { privateDir, putObject } from "../../core/storage.js";
import { getSettingsMap } from "../settings/service.js";
import { syncHoliday } from "../holiday/service.js";

export interface LineInput { productId: string | null; description: string; quantity: number; unitPriceCents: number; vatRateBp: number; discountBp: number; unit: string }
export { computeTotals, lineNet };

export const quotationLink = (token: string) => `${env.WEB_ORIGIN}/q/${token}`;
export const newPublicToken = () => randomToken(24);

export async function quotationSettings() {
  const s = (await getSettingsMap(["business.quotations"]))["business.quotations"];
  return {
    validityDays: s?.validityDays ?? 30,
    vatRates: (s?.vatRates ?? [{ label: "21 %", bp: 2100 }, { label: "9 %", bp: 900 }, { label: "0 %", bp: 0 }]) as { label: string; bp: number }[],
    defaultVatBp: s?.defaultVatBp ?? 2100,
    termsNl: s?.termsNl ?? "",
    termsEn: s?.termsEn ?? "",
  };
}

/** Quotation is past its validity date (end of that day, Amsterdam time is close enough to UTC+1/2 for a date). */
export const isExpired = (q: { validUntil: Date }) => new Date(q.validUntil.getTime() + 86_400_000) < new Date();

/* ───── Service request integration ───── */

/** Keeps a linked service request in step with its quotation (customer-visible history). */
export async function syncServiceRequest(tx: Tx, q: { sourceType: string; sourceId: string | null; reference: string }, event: "SENT" | "ACCEPTED" | "DECLINED", actorId: string | null) {
  if (q.sourceType === "RENTAL" && q.sourceId) return syncRental(tx, q.sourceId, q.reference, event, actorId);
  if (q.sourceType === "HOLIDAY" && q.sourceId) return syncHoliday(tx, q.sourceId, q.reference, event, actorId);
  if (q.sourceType !== "SERVICE" || !q.sourceId) return;
  const sr = await tx.serviceRequest.findUnique({ where: { id: q.sourceId } });
  if (!sr) return;
  if (event === "SENT" && sr.status === "QUOTATION") {
    await tx.serviceRequest.update({ where: { id: sr.id }, data: { status: "CUSTOMER_APPROVAL" } });
    await tx.serviceStatusHistory.create({ data: { serviceRequestId: sr.id, fromStatus: sr.status, toStatus: "CUSTOMER_APPROVAL", note: `Quotation ${q.reference} sent`, isInternal: false, actorId } });
  } else if (event !== "SENT") {
    await tx.serviceStatusHistory.create({ data: { serviceRequestId: sr.id, fromStatus: sr.status, toStatus: sr.status, note: `Quotation ${q.reference} ${event === "ACCEPTED" ? "accepted" : "declined"} by the customer`, isInternal: false, actorId } });
  }
}

/** Rental bookings: a sent quotation moves a request to QUOTED; decisions are noted in the history. */
async function syncRental(tx: Tx, bookingId: string, reference: string, event: "SENT" | "ACCEPTED" | "DECLINED", actorId: string | null) {
  const b = await tx.rentalBooking.findUnique({ where: { id: bookingId } });
  if (!b) return;
  if (event === "SENT" && b.status === "REQUESTED") {
    await tx.rentalBooking.update({ where: { id: b.id }, data: { status: "QUOTED" } });
    await tx.rentalStatusHistory.create({ data: { bookingId: b.id, fromStatus: b.status, toStatus: "QUOTED", note: `Quotation ${reference} sent`, isInternal: false, actorId } });
  } else if (event !== "SENT") {
    await tx.rentalStatusHistory.create({ data: { bookingId: b.id, fromStatus: b.status, toStatus: b.status, note: `Quotation ${reference} ${event === "ACCEPTED" ? "accepted" : "declined"} by the customer`, isInternal: false, actorId } });
  }
}

/* ───── PDF ───── */

const T = {
  nl: { quotation: "Offerte", reference: "Offertenummer", date: "Datum", validUntil: "Geldig tot", customer: "Klant", description: "Omschrijving", qty: "Aantal", price: "Prijs", discount: "Korting", vat: "Btw", amount: "Bedrag", subtotal: "Subtotaal (excl. btw)", vatOn: "Btw {rate} over {base}", total: "Totaal (incl. btw)", accept: "Akkoord geven kan online via:", version: "versie", page: "Pagina", kvk: "KvK", vatNo: "Btw-nr.", draft: "CONCEPT", units: { PIECE: "st.", HOUR: "uur", DAY: "dag", WEEK: "week", MONTH: "maand" } as Record<string, string> },
  en: { quotation: "Quotation", reference: "Quotation number", date: "Date", validUntil: "Valid until", customer: "Customer", description: "Description", qty: "Qty", price: "Price", discount: "Discount", vat: "VAT", amount: "Amount", subtotal: "Subtotal (excl. VAT)", vatOn: "VAT {rate} on {base}", total: "Total (incl. VAT)", accept: "You can accept online at:", version: "version", page: "Page", kvk: "CoC", vatNo: "VAT no.", draft: "DRAFT", units: { PIECE: "pcs", HOUR: "hour", DAY: "day", WEEK: "week", MONTH: "month" } as Record<string, string> },
};

export const eur = (cents: number, locale = "nl") => new Intl.NumberFormat(locale === "en" ? "en-IE" : "nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100);
const pct = (bp: number) => `${(bp / 100).toLocaleString("nl-NL", { maximumFractionDigits: 2 })}%`;

export async function renderQuotationPdf(id: string): Promise<Buffer> {
  const q = await prisma.quotation.findUniqueOrThrow({ where: { id }, include: { items: { orderBy: { sortOrder: "asc" } }, customer: { include: { organization: true } } } });
  const settings = await getSettingsMap(["general.company", "general.address", "business.contact", "branding.colors"]);
  const qs = await quotationSettings();
  const company = settings["general.company"] ?? {};
  const address = settings["general.address"] ?? {};
  const contact = settings["business.contact"] ?? {};
  const navy = settings["branding.colors"]?.navy ?? "#0A2A3F";
  const primary = settings["branding.colors"]?.primary ?? "#1E7395";
  const lang = q.locale === "en" ? "en" : "nl";
  const t = T[lang];
  const day = (d: Date) => d.toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });
  const totals = computeTotals(q.items);
  const draft = !["SENT", "ACCEPTED", "DECLINED", "EXPIRED", "REVISED"].includes(q.status);

  const doc = new PDFDocument({ size: "A4", margin: 50, bufferPages: true, info: { Title: `${t.quotation} ${q.reference}`, Author: company.legalName || company.name || "Fermeditech" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  // Header
  doc.rect(0, 0, doc.page.width, 90).fill(navy);
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(22).text(company.name || "Fermeditech", 50, 32);
  doc.font("Helvetica").fontSize(9).text([company.legalName, address.street, `${address.postalCode ?? ""} ${address.city ?? ""}`.trim()].filter(Boolean).join(" · "), 50, 60);
  doc.text([contact.customerServicePhone, contact.customerServiceEmail].filter(Boolean).join(" · "), 50, 72);
  if (draft) doc.font("Helvetica-Bold").fontSize(14).text(t.draft, 0, 38, { align: "right", width: doc.page.width - 50 });

  // Title & meta
  doc.fillColor(navy).font("Helvetica-Bold").fontSize(18).text(`${t.quotation}${q.title ? `: ${q.title}` : ""}`, 50, 115);
  const metaTop = 150;
  doc.font("Helvetica").fontSize(10).fillColor("#333333");
  const meta: [string, string][] = [[t.reference, `${q.reference}${q.version > 1 ? ` (${t.version} ${q.version})` : ""}`], [t.date, day(q.sentAt ?? q.createdAt)], [t.validUntil, day(q.validUntil)]];
  meta.forEach(([k, v], i) => { doc.font("Helvetica-Bold").text(k, 330, metaTop + i * 15, { width: 100 }); doc.font("Helvetica").text(v, 430, metaTop + i * 15, { width: 120 }); });
  doc.font("Helvetica-Bold").text(t.customer, 50, metaTop);
  const cust = [q.customer.organization?.name, q.customer.name, q.customer.street, [q.customer.postalCode, q.customer.city].filter(Boolean).join(" "), q.customer.email].filter(Boolean) as string[];
  doc.font("Helvetica").text(cust.join("\n"), 50, metaTop + 15, { width: 260 });

  let y = Math.max(doc.y, metaTop + 50) + 20;
  if (q.introText) {
    doc.fontSize(10).fillColor("#333333").text(q.introText, 50, y, { width: 495 });
    y = doc.y + 15;
  }

  // Lines table
  const cols = { desc: 50, qty: 290, price: 340, disc: 405, vat: 450, amount: 490 };
  const header = () => {
    doc.rect(50, y, 495, 20).fill("#EEF3F7");
    doc.fillColor(navy).font("Helvetica-Bold").fontSize(9);
    doc.text(t.description, cols.desc + 4, y + 6, { width: 230 });
    doc.text(t.qty, cols.qty, y + 6, { width: 45, align: "right" });
    doc.text(t.price, cols.price, y + 6, { width: 60, align: "right" });
    doc.text(t.discount, cols.disc, y + 6, { width: 40, align: "right" });
    doc.text(t.vat, cols.vat, y + 6, { width: 35, align: "right" });
    doc.text(t.amount, cols.amount, y + 6, { width: 55, align: "right" });
    y += 26;
  };
  header();
  doc.font("Helvetica").fontSize(9).fillColor("#222222");
  for (const l of q.items) {
    const h = Math.max(doc.heightOfString(l.description, { width: 230 }), 11) + 8;
    if (y + h > doc.page.height - 120) { doc.addPage(); y = 50; header(); doc.font("Helvetica").fontSize(9).fillColor("#222222"); }
    const n = lineNet(l);
    doc.text(l.description, cols.desc + 4, y, { width: 230 });
    doc.text(`${l.quantity} ${t.units[l.unit] ?? ""}`.trim(), cols.qty, y, { width: 45, align: "right" });
    doc.text(eur(l.unitPriceCents, lang), cols.price, y, { width: 60, align: "right" });
    doc.text(l.discountBp ? pct(l.discountBp) : "", cols.disc, y, { width: 40, align: "right" });
    doc.text(pct(l.vatRateBp), cols.vat, y, { width: 35, align: "right" });
    doc.text(eur(n.net, lang), cols.amount, y, { width: 55, align: "right" });
    y += h;
    doc.moveTo(50, y - 3).lineTo(545, y - 3).strokeColor("#E2E8F0").lineWidth(0.5).stroke();
  }

  // Totals
  if (y > doc.page.height - 180) { doc.addPage(); y = 50; }
  y += 8;
  const totalLine = (label: string, value: string, bold = false) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 11 : 9.5).fillColor(bold ? navy : "#222222");
    doc.text(label, 300, y, { width: 180, align: "right" });
    doc.text(value, 485, y, { width: 60, align: "right" });
    y += bold ? 18 : 14;
  };
  totalLine(t.subtotal, eur(totals.subtotalCents, lang));
  for (const r of totals.vatByRate) totalLine(t.vatOn.replace("{rate}", pct(r.bp)).replace("{base}", eur(r.base, lang)), eur(r.vat, lang));
  doc.moveTo(300, y).lineTo(545, y).strokeColor(navy).lineWidth(1).stroke();
  y += 6;
  totalLine(t.total, eur(totals.totalCents, lang), true);

  // Terms & acceptance
  y += 18;
  const terms = lang === "en" ? qs.termsEn : qs.termsNl;
  if (terms) { doc.font("Helvetica").fontSize(8.5).fillColor("#4B5563").text(terms, 50, y, { width: 495 }); y = doc.y + 10; }
  if (q.publicToken && !draft) {
    doc.font("Helvetica").fontSize(9).fillColor("#222222").text(t.accept, 50, y);
    doc.fillColor(primary).text(quotationLink(q.publicToken), 50, doc.y + 2, { link: quotationLink(q.publicToken), underline: true });
  }

  // Footer on every page
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // writing inside the bottom margin must not start a new page
    doc.font("Helvetica").fontSize(7.5).fillColor("#6B7280");
    const legal = [company.legalName || company.name, company.kvkNumber ? `${t.kvk} ${company.kvkNumber}` : "", company.vatNumber ? `${t.vatNo} ${company.vatNumber}` : "", `${t.page} ${i + 1}/${range.count}`].filter(Boolean).join(" · ");
    doc.text(legal, 50, doc.page.height - 40, { width: 495, align: "center", lineBreak: false });
  }
  doc.end();
  return done;
}

/** Freezes the PDF of a sent quotation in private storage (the customer's copy never changes). */
export async function freezePdf(id: string, reference: string, version: number) {
  const pdf = await renderQuotationPdf(id);
  const key = `quotation-${reference}-v${version}-${randomToken(8)}.pdf`;
  await putObject("PRIVATE", key, pdf);
  await prisma.quotation.update({ where: { id }, data: { pdfKey: key } });
  return key;
}

/** The PDF to hand out: the frozen copy when sent, otherwise a fresh (draft) rendering. */
export async function quotationPdf(q: { id: string; pdfKey: string | null }) {
  if (q.pdfKey) return readFile(path.join(privateDir, q.pdfKey));
  return renderQuotationPdf(q.id);
}
