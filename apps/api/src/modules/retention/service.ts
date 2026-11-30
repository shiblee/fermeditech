// Retention (spec §32, GDPR art. 5(1)(e)): personal data is kept no longer than needed.
// Each policy covers one kind of data with a fixed action; the period and on/off switch are editable.
// Records kept for legal obligations (quotations, device service history) are not touched here.
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../core/db.js";
import { deleteObject } from "../../core/storage.js";

export interface PolicyDef { entity: string; label: string; retainDays: number; action: "ANONYMIZE" | "DELETE"; legalBasis: string; description: string; minDays: number }

export const POLICIES: PolicyDef[] = [
  { entity: "inquiries", label: "Closed inquiries", retainDays: 730, action: "ANONYMIZE", minDays: 30, legalBasis: "Legitimate interest (customer service follow-up)", description: "Message, subject and form details of inquiries closed, resolved or converted longer ago than the period are removed. The reference and type remain for statistics." },
  { entity: "spam_inquiries", label: "Spam inquiries", retainDays: 30, action: "DELETE", minDays: 1, legalBasis: "None needed after spam review", description: "Inquiries marked as spam are deleted." },
  { entity: "holiday_health_data", label: "Holiday oxygen health details", retainDays: 365, action: "ANONYMIZE", minDays: 30, legalBasis: "Explicit consent (art. 9(2)(a)) for the trip only", description: "Equipment needs, prescribed flow, stay address and notes are removed this long after the return date. The request itself remains for accounting." },
  { entity: "travel_documents", label: "Generated travel documents", retainDays: 90, action: "DELETE", minDays: 7, legalBasis: "Needed for the trip only", description: "Customs declarations and equipment ID PDFs are deleted this long after the return date." },
  { entity: "rental_addresses", label: "Rental delivery addresses", retainDays: 730, action: "ANONYMIZE", minDays: 30, legalBasis: "Contract performance", description: "Delivery address and customer notes of closed or cancelled rentals are removed." },
  { entity: "privacy_exports", label: "Privacy request exports", retainDays: 30, action: "DELETE", minDays: 1, legalBasis: "Needed to answer the request only", description: "Data exports made for access requests are deleted this long after the request was closed." },
  { entity: "analytics_events", label: "Website statistics", retainDays: 395, action: "DELETE", minDays: 30, legalBasis: "Consent", description: "Anonymous page-view events older than the period are deleted." },
  { entity: "email_logs", label: "E-mail delivery log", retainDays: 365, action: "DELETE", minDays: 30, legalBasis: "Legitimate interest (delivery troubleshooting)", description: "Delivery records of sent e-mails (no message contents are stored)." },
  { entity: "notifications", label: "Read portal notifications", retainDays: 180, action: "DELETE", minDays: 7, legalBasis: "Service provision", description: "Notifications the customer has read." },
  { entity: "audit_logs", label: "Audit log", retainDays: 730, action: "DELETE", minDays: 365, legalBasis: "Legitimate interest and accountability (art. 5(2))", description: "Records of who did what in the admin. Keep at least one year." },
  { entity: "security_tokens", label: "Expired sessions and links", retainDays: 7, action: "DELETE", minDays: 1, legalBasis: "Security", description: "Expired sign-in sessions and used or expired e-mail links." },
];

const DAY = 86_400_000;
const before = (days: number, now: Date) => new Date(now.getTime() - days * DAY);

type Runner = (cutoff: Date, dryRun: boolean) => Promise<number>;

const RUNNERS: Record<string, Runner> = {
  inquiries: async (cutoff, dry) => {
    const where = { status: { in: ["CLOSED", "RESOLVED", "CONVERTED"] }, updatedAt: { lt: cutoff }, NOT: { message: "[removed: retention]" } };
    if (dry) return prisma.inquiry.count({ where });
    const ids = (await prisma.inquiry.findMany({ where, select: { id: true } })).map((i) => i.id);
    await prisma.inquiryNote.updateMany({ where: { inquiryId: { in: ids }, kind: { not: "STATUS" } }, data: { body: "[removed: retention]" } });
    return (await prisma.inquiry.updateMany({ where: { id: { in: ids } }, data: { message: "[removed: retention]", subject: "[removed]", payload: Prisma.DbNull } })).count;
  },
  spam_inquiries: async (cutoff, dry) => {
    const where = { status: "SPAM", createdAt: { lt: cutoff } };
    return dry ? prisma.inquiry.count({ where }) : (await prisma.inquiry.deleteMany({ where })).count;
  },
  holiday_health_data: async (cutoff, dry) => {
    const where = { travelTo: { lt: cutoff }, NOT: { notes: "[removed: retention]" } };
    if (dry) return prisma.holidayRequest.count({ where });
    return (await prisma.holidayRequest.updateMany({ where, data: { equipment: { items: [], flowRate: "" }, existingDevice: null, notes: "[removed: retention]", destinationAddress: {}, internalNotes: null } })).count;
  },
  travel_documents: async (cutoff, dry) => {
    const docs = await prisma.travelDocument.findMany({ where: { request: { travelTo: { lt: cutoff } } } });
    if (dry) return docs.length;
    for (const d of docs) if (d.fileKey) await deleteObject("PRIVATE", d.fileKey);
    return (await prisma.travelDocument.deleteMany({ where: { id: { in: docs.map((d) => d.id) } } })).count;
  },
  rental_addresses: async (cutoff, dry) => {
    const where = { status: { in: ["CLOSED", "CANCELLED"] }, updatedAt: { lt: cutoff }, OR: [{ deliveryAddress: { not: Prisma.DbNull } }, { customerNotes: { not: null } }] };
    if (dry) return prisma.rentalBooking.count({ where });
    return (await prisma.rentalBooking.updateMany({ where, data: { deliveryAddress: Prisma.DbNull, customerNotes: null } })).count;
  },
  privacy_exports: async (cutoff, dry) => {
    const rows = await prisma.privacyRequest.findMany({ where: { exportKey: { not: null }, completedAt: { lt: cutoff } } });
    if (dry) return rows.length;
    for (const r of rows) await deleteObject("PRIVATE", r.exportKey!);
    return (await prisma.privacyRequest.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { exportKey: null } })).count;
  },
  analytics_events: async (cutoff, dry) => (dry ? prisma.analyticsEvent.count({ where: { createdAt: { lt: cutoff } } }) : (await prisma.analyticsEvent.deleteMany({ where: { createdAt: { lt: cutoff } } })).count),
  email_logs: async (cutoff, dry) => {
    const where = { createdAt: { lt: cutoff }, status: { in: ["SENT" as const, "FAILED" as const, "SKIPPED" as const] } };
    return dry ? prisma.emailLog.count({ where }) : (await prisma.emailLog.deleteMany({ where })).count;
  },
  notifications: async (cutoff, dry) => {
    const where = { readAt: { lt: cutoff } };
    return dry ? prisma.notification.count({ where }) : (await prisma.notification.deleteMany({ where })).count;
  },
  audit_logs: async (cutoff, dry) => (dry ? prisma.auditLog.count({ where: { createdAt: { lt: cutoff } } }) : (await prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } })).count),
  security_tokens: async (cutoff, dry) => {
    const sessions = { expiresAt: { lt: cutoff } };
    const tokens = { OR: [{ expiresAt: { lt: cutoff } }, { usedAt: { lt: cutoff } }] };
    if (dry) return (await prisma.session.count({ where: sessions })) + (await prisma.authToken.count({ where: tokens }));
    return (await prisma.session.deleteMany({ where: sessions })).count + (await prisma.authToken.deleteMany({ where: tokens })).count;
  },
};

export async function ensurePolicies() {
  for (const p of POLICIES) {
    await prisma.retentionPolicy.upsert({ where: { entity: p.entity }, create: { entity: p.entity, retainDays: p.retainDays, action: p.action, legalBasis: p.legalBasis }, update: {} });
  }
}

/** Applies active policies. `dryRun` only counts. With `force`, a policy runs even if it already ran today. */
export async function runRetention(opts: { dryRun?: boolean; only?: string; force?: boolean; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  await ensurePolicies();
  const rows = await prisma.retentionPolicy.findMany({ where: opts.only ? { entity: opts.only } : {} });
  const results: Record<string, number | string> = {};
  for (const row of rows) {
    const run = RUNNERS[row.entity];
    if (!run) continue;
    if (!opts.dryRun && !row.isActive) { results[row.entity] = "inactive"; continue; }
    if (!opts.dryRun && !opts.force && row.lastRunAt && now.getTime() - row.lastRunAt.getTime() < 20 * 3600_000) { results[row.entity] = "already ran today"; continue; }
    const count = await run(before(row.retainDays, now), Boolean(opts.dryRun));
    results[row.entity] = count;
    if (!opts.dryRun) await prisma.retentionPolicy.update({ where: { entity: row.entity }, data: { lastRunAt: now, lastResult: { count, at: now.toISOString() } } });
  }
  return results;
}
