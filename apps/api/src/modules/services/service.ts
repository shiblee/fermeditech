// Service requests (spec §10–11): maintenance, repair, installation, inspection and 24/7 breakdowns.
// One table, two workflows (packages/shared/workflows): `breakdown` for BREAKDOWN, `serviceRequest` otherwise.
import type { Request } from "express";
import { type PermissionKey, type WorkflowName } from "@fermeditech/shared";
import { prisma, type Tx } from "../../core/db.js";
import { queueEmail } from "../../core/mail.js";
import { can } from "../../core/rbac.js";
import { nextReference } from "../../core/reference.js";
import { getSettingsMap } from "../settings/service.js";

export type ServiceType = "MAINTENANCE" | "REPAIR" | "BREAKDOWN" | "INSTALLATION" | "INSPECTION";
export const SERVICE_TYPES = ["MAINTENANCE", "REPAIR", "BREAKDOWN", "INSTALLATION", "INSPECTION"] as const;

export const workflowFor = (type: string): WorkflowName => (type === "BREAKDOWN" ? "breakdown" : "serviceRequest");
export const moduleFor = (type: string) => (type === "BREAKDOWN" ? "breakdowns" : "service_requests");
export const perm = (type: string, action: string) => `${moduleFor(type)}.${action}` as PermissionKey;

/** Statuses after which a request is no longer open. */
export const CLOSED_STATUSES = ["COMPLETED", "CLOSED", "CANCELLED", "RESOLVED"];
export const DONE_STATUS: Record<string, string> = { serviceRequest: "COMPLETED", breakdown: "COMPLETED" };

export const TYPE_LABEL: Record<string, { nl: string; en: string }> = {
  MAINTENANCE: { nl: "onderhoud", en: "maintenance" },
  REPAIR: { nl: "reparatie", en: "repair" },
  BREAKDOWN: { nl: "een storing", en: "a breakdown" },
  INSTALLATION: { nl: "installatie", en: "installation" },
  INSPECTION: { nl: "keuring", en: "inspection" },
};

/** Labels the sender sees in e-mails. Internal steps are grouped into plain-language stages. */
export const CUSTOMER_STATUS: Record<string, { nl: string; en: string }> = {
  SUBMITTED: { nl: "Ontvangen", en: "Received" },
  UNDER_REVIEW: { nl: "In behandeling", en: "Being reviewed" },
  QUOTATION: { nl: "Offerte in voorbereiding", en: "Quotation being prepared" },
  CUSTOMER_APPROVAL: { nl: "Wacht op uw akkoord", en: "Waiting for your approval" },
  SCHEDULED: { nl: "Ingepland", en: "Scheduled" },
  RESCHEDULED: { nl: "Wordt opnieuw ingepland", en: "Being rescheduled" },
  TECHNICIAN_ASSIGNED: { nl: "Monteur toegewezen", en: "Technician assigned" },
  IN_PROGRESS: { nl: "In uitvoering", en: "In progress" },
  QUALITY_CHECK: { nl: "Eindcontrole", en: "Final check" },
  COMPLETED: { nl: "Afgerond", en: "Completed" },
  CLOSED: { nl: "Gesloten", en: "Closed" },
  REOPENED: { nl: "Heropend", en: "Reopened" },
  CANCELLED: { nl: "Geannuleerd", en: "Cancelled" },
  ASSESSED: { nl: "Beoordeeld", en: "Assessed" },
  DISPATCHED: { nl: "Monteur onderweg", en: "Technician on the way" },
  ON_SITE: { nl: "Monteur ter plaatse", en: "Technician on site" },
  REPLACEMENT_ALLOCATED: { nl: "Vervangend apparaat geregeld", en: "Replacement device arranged" },
  ESCALATED: { nl: "Opgeschaald", en: "Escalated" },
  RESOLVED: { nl: "Opgelost", en: "Resolved" },
};
export const statusLabel = (status: string, locale: string) => (CUSTOMER_STATUS[status] ?? { nl: status, en: status })[locale === "en" ? "en" : "nl"];


/* ───── Object-level access for technicians ───── */

/** Users who cannot assign work but are technicians only see requests assigned to them. Every admin has
 *  full access, so today this only applies if that changes. */
export async function technicianScope(req: Request): Promise<string | null> {
  if (can(req, "service_requests.assign") || can(req, "breakdowns.assign")) return null;
  const t = await prisma.technician.findUnique({ where: { userId: req.auth!.user.id } });
  return t?.id ?? null;
}
export const assignedFilter = (technicianId: string | null) =>
  technicianId ? { assignments: { some: { technicianId, unassignedAt: null } } } : {};

/* ───── Creation ───── */

export interface NewRequest {
  type: ServiceType;
  contactName: string;
  contactEmail: string;
  contactPhone: string | null;
  manufacturerName: string | null;
  modelName: string | null;
  serialNumber: string | null;
  issueDescription: string;
  serviceLocation: Record<string, string> | null;
  preferredDate: Date | null;
  locale: string;
  priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  actorId: string | null;
  source: string;
}

export async function createServiceRequest(tx: Tx, r: NewRequest) {
  const reference = await nextReference(tx, r.type === "BREAKDOWN" ? "BRK" : "SRV");
  const sr = await tx.serviceRequest.create({
    data: {
      reference, type: r.type, status: "SUBMITTED", priority: r.priority ?? (r.type === "BREAKDOWN" ? "HIGH" : "NORMAL"),
      contactName: r.contactName, contactEmail: r.contactEmail, contactPhone: r.contactPhone, manufacturerName: r.manufacturerName, modelName: r.modelName, serialNumber: r.serialNumber,
      issueDescription: r.issueDescription, serviceLocation: r.serviceLocation ?? undefined, preferredDate: r.preferredDate, locale: r.locale,
    },
  });
  await tx.serviceStatusHistory.create({ data: { serviceRequestId: sr.id, fromStatus: null, toStatus: "SUBMITTED", note: `Received via ${r.source}`, isInternal: false, actorId: r.actorId } });
  return sr;
}

/* ───── E-mails to the sender ───── */

type SR = { id: string; reference: string; type: string; contactName: string; contactEmail: string; manufacturerName: string | null; modelName: string | null; serialNumber: string | null; locale: string };

function sender(sr: SR) {
  return { email: sr.contactEmail, name: sr.contactName, locale: sr.locale === "en" ? "en" : "nl" };
}

export async function notifyReceived(sr: SR) {
  const c = sender(sr);
  const contact = (await getSettingsMap(["business.contact"]))["business.contact"] ?? {};
  const lang = c.locale === "en" ? "en" : "nl";
  await queueEmail({
    to: c.email, templateKey: "service.received", locale: lang, relatedType: "service_request", relatedId: sr.id, idempotencyKey: `service:${sr.id}:received`,
    vars: {
      name: c.name, reference: sr.reference, typeLabel: TYPE_LABEL[sr.type]![lang],
      deviceName: [sr.manufacturerName, sr.modelName, sr.serialNumber ? `(${sr.serialNumber})` : ""].filter(Boolean).join(" ") || "—",
      emergencyPhone: contact.emergencyPhone ?? "",
    },
  });
}

export async function notifyUpdate(sr: SR, status: string, note: string, key: string) {
  const c = sender(sr);
  await queueEmail({
    to: c.email, templateKey: "service.update", locale: c.locale, relatedType: "service_request", relatedId: sr.id, idempotencyKey: key,
    vars: { name: c.name, reference: sr.reference, statusLabel: statusLabel(status, c.locale), note },
  });
}

export async function notifyAppointment(sr: SR & { serviceLocation: unknown }, startsAt: Date, endsAt: Date, note: string, key: string) {
  const c = sender(sr);
  const lang = c.locale === "en" ? "en" : "nl";
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleString(lang === "en" ? "en-GB" : "nl-NL", { ...o, timeZone: "Europe/Amsterdam" });
  const when = `${fmt(startsAt, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, ${fmt(startsAt, { hour: "2-digit", minute: "2-digit" })}–${fmt(endsAt, { hour: "2-digit", minute: "2-digit" })}`;
  const loc = (sr.serviceLocation ?? {}) as Record<string, string>;
  const address = [loc.street, [loc.postalCode, loc.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—";
  await queueEmail({
    to: c.email, templateKey: "service.appointment", locale: lang, relatedType: "service_request", relatedId: sr.id, idempotencyKey: key,
    vars: { name: c.name, reference: sr.reference, when, address, note },
  });
}

