// Training (spec §15): seats, notifications and certificates.
import PDFDocument from "pdfkit";
import { prisma, type Tx } from "../../core/db.js";
import { env } from "../../core/env.js";
import { randomToken } from "../../core/crypto.js";
import { queueEmail } from "../../core/mail.js";
import { putObject } from "../../core/storage.js";
import { getSettingsMap } from "../settings/service.js";

/** Participants on confirmed bookings of a session. */
export async function seatsTaken(db: Tx | typeof prisma, sessionId: string, exceptBookingId?: string) {
  return db.participant.count({ where: { booking: { sessionId, status: "CONFIRMED", ...(exceptBookingId ? { NOT: { id: exceptBookingId } } : {}) } } });
}

/** Serialises seat allocation per session (transaction-scoped advisory lock). */
export async function lockSession(tx: Tx, sessionId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`training-session:${sessionId}`}))`;
}

export const verifyUrl = (token: string) => `${env.WEB_ORIGIN}/c/${token}`;

export const BOOKING_STATUS: Record<string, { nl: string; en: string }> = {
  REQUESTED: { nl: "Aanvraag ontvangen", en: "Request received" },
  WAITLISTED: { nl: "Op de wachtlijst", en: "On the waiting list" },
  CONFIRMED: { nl: "Bevestigd", en: "Confirmed" },
  COMPLETED: { nl: "Afgerond", en: "Completed" },
  CANCELLED: { nl: "Geannuleerd", en: "Cancelled" },
};

async function contact(customerId: string) {
  const c = await prisma.customer.findUniqueOrThrow({ where: { id: customerId }, include: { user: { select: { id: true, firstName: true, locale: true, isActive: true, emailVerifiedAt: true } } } });
  return { email: c.email, firstName: c.user?.firstName ?? c.name.split(" ")[0] ?? c.name, locale: c.user?.locale ?? c.preferredLocale, userId: c.user?.isActive && c.user.emailVerifiedAt ? c.user.id : null };
}

export async function notifyBooking(bookingId: string, status: string, note: string, key: string) {
  const b = await prisma.trainingBooking.findUniqueOrThrow({ where: { id: bookingId }, include: { session: true, participants: true } });
  const courseId = b.session?.courseId ?? b.courseId;
  const c = await contact(b.customerId);
  const lang = c.locale === "en" ? "en" : "nl";
  const tr = courseId ? await prisma.trainingTranslation.findMany({ where: { courseId } }) : [];
  const course = (tr.find((x) => x.locale === lang) ?? tr[0])?.title ?? "";
  const fmt = (d: Date) => d.toLocaleString(lang === "en" ? "en-GB" : "nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
  const when = b.session ? `${fmt(b.session.startsAt)}${b.session.location ? ` · ${b.session.location}` : ""}` : lang === "en" ? "date to be agreed" : "datum in overleg";
  if (c.userId) await prisma.notification.create({ data: { userId: c.userId, kind: "training.update", payload: { bookingId, reference: b.reference, status, course } } });
  await queueEmail({
    to: c.email, templateKey: "training.update", locale: lang, relatedType: "training_booking", relatedId: bookingId, idempotencyKey: key,
    vars: { firstName: c.firstName, reference: b.reference, course, when, participants: String(b.participants.length), statusLabel: BOOKING_STATUS[status]![lang], note, actionUrl: c.userId ? `${env.WEB_ORIGIN}/portal/training` : "" },
  });
}

/* ───── Certificates ───── */

export async function issueCertificate(participantId: string, approvedBy: string, tx: Tx) {
  const p = await tx.participant.findUniqueOrThrow({ where: { id: participantId }, include: { booking: { include: { session: { include: { course: { include: { translations: true } }, trainer: true } } } } } });
  const session = p.booking.session!;
  const course = session.course;
  const year = new Date().getFullYear();
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO reference_counters (prefix, year, value) VALUES ('CRT', ${year}, 1)
    ON CONFLICT (prefix, year) DO UPDATE SET value = reference_counters.value + 1 RETURNING value`;
  const number = `FMT-${year}-${String(rows[0]!.value).padStart(5, "0")}`;
  const validUntil = course.certificateValidityMonths ? new Date(new Date(session.endsAt).setMonth(session.endsAt.getMonth() + course.certificateValidityMonths)) : null;
  return tx.trainingCertificate.create({ data: { participantId, number, approvedBy, validUntil, verifyToken: randomToken(18) } });
}

export async function renderCertificatePdf(certificateId: string) {
  const cert = await prisma.trainingCertificate.findUniqueOrThrow({ where: { id: certificateId }, include: { participant: { include: { booking: { include: { session: { include: { course: { include: { translations: true } }, trainer: true } } } } } } } });
  const session = cert.participant.booking.session!;
  const lang = session.language === "en" ? "en" : "nl";
  const tr = session.course.translations.find((t) => t.locale === lang) ?? session.course.translations[0]!;
  const settings = await getSettingsMap(["general.company", "branding.colors"]);
  const company = settings["general.company"] ?? {};
  const navy = settings["branding.colors"]?.navy ?? "#0A2A3F";
  const accent = settings["branding.colors"]?.accent ?? "#D6323B";
  const day = (d: Date) => d.toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });
  const T = lang === "en"
    ? { title: "Certificate", awarded: "This certifies that", completed: "has successfully completed the training", on: "on", valid: "Valid until", number: "Certificate number", verify: "Verify this certificate at", trainer: "Trainer" }
    : { title: "Certificaat", awarded: "Hierbij verklaren wij dat", completed: "met goed gevolg de training heeft afgerond", on: "op", valid: "Geldig tot", number: "Certificaatnummer", verify: "Controleer dit certificaat via", trainer: "Trainer" };

  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 0, info: { Title: `${T.title} ${cert.number}`, Author: company.legalName || company.name || "Fermeditech" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
  const W = doc.page.width, H = doc.page.height;
  doc.rect(24, 24, W - 48, H - 48).lineWidth(3).strokeColor(navy).stroke();
  doc.rect(34, 34, W - 68, H - 68).lineWidth(0.8).strokeColor(accent).stroke();
  doc.fillColor(navy).font("Helvetica-Bold").fontSize(16).text(company.name || "Fermeditech", 0, 70, { align: "center", width: W });
  doc.fontSize(40).text(T.title, 0, 110, { align: "center", width: W });
  doc.font("Helvetica").fontSize(14).fillColor("#333333").text(T.awarded, 0, 185, { align: "center", width: W });
  doc.font("Helvetica-Bold").fontSize(30).fillColor(navy).text(cert.participant.name, 0, 212, { align: "center", width: W });
  doc.font("Helvetica").fontSize(14).fillColor("#333333").text(T.completed, 0, 262, { align: "center", width: W });
  doc.font("Helvetica-Bold").fontSize(20).fillColor(navy).text(tr.title, 80, 290, { align: "center", width: W - 160 });
  doc.font("Helvetica").fontSize(12).fillColor("#333333").text(`${T.on} ${day(session.endsAt)}${session.location ? ` · ${session.location}` : ""}`, 0, doc.y + 8, { align: "center", width: W });
  if (tr.certificateText) doc.fontSize(10).fillColor("#4B5563").text(tr.certificateText, 120, doc.y + 12, { align: "center", width: W - 240 });
  const bottom = H - 120;
  doc.fontSize(10).fillColor("#333333");
  doc.text(`${T.number}: ${cert.number}`, 70, bottom);
  if (cert.validUntil) doc.text(`${T.valid}: ${day(cert.validUntil)}`, 70, bottom + 15);
  if (session.trainer) doc.text(`${T.trainer}: ${session.trainer.name}`, 70, bottom + 30);
  doc.text(T.verify, W - 370, bottom, { width: 300, align: "right" });
  doc.fillColor(navy).text(verifyUrl(cert.verifyToken), W - 370, bottom + 15, { width: 300, align: "right", link: verifyUrl(cert.verifyToken) });
  doc.end();
  const pdf = await done;
  const key = `certificate-${cert.number}-${randomToken(6)}.pdf`;
  await putObject("PRIVATE", key, pdf);
  await prisma.trainingCertificate.update({ where: { id: cert.id }, data: { fileKey: key } });
  return key;
}
