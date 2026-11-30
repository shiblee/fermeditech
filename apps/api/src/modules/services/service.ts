// Service requests (spec §10–11): maintenance, repair, installation, inspection and 24/7 breakdowns.
// One table, two workflows (packages/shared/workflows): `breakdown` for BREAKDOWN, `serviceRequest` otherwise.
import type { Request } from "express";
import { normalizeSerial, type PermissionKey, type WorkflowName } from "@fermeditech/shared";
import { prisma, type Tx } from "../../core/db.js";
import { env } from "../../core/env.js";
import { queueEmail } from "../../core/mail.js";
import { can } from "../../core/rbac.js";
import { nextReference } from "../../core/reference.js";
import { getSettingsMap } from "../settings/service.js";
import { completeMaintenance, setMaintenanceStatus } from "../devices/service.js";

export type ServiceType = "MAINTENANCE" | "REPAIR" | "BREAKDOWN" | "INSTALLATION" | "INSPECTION";
export const SERVICE_TYPES = ["MAINTENANCE", "REPAIR", "BREAKDOWN", "INSTALLATION", "INSPECTION"] as const;

export const workflowFor = (type: string): WorkflowName => (type === "BREAKDOWN" ? "breakdown" : "serviceRequest");
export const moduleFor = (type: string) => (type === "BREAKDOWN" ? "breakdowns" : "service_requests");
export const perm = (type: string, action: string) => `${moduleFor(type)}.${action}` as PermissionKey;

/** Statuses after which a request is no longer open. */
export const CLOSED_STATUSES = ["COMPLETED", "CLOSED", "CANCELLED", "RESOLVED"];
export const DONE_STATUS: Record<string, string> = { serviceRequest: "COMPLETED", breakdown: "RESOLVED" };

export const TYPE_LABEL: Record<string, { nl: string; en: string }> = {
  MAINTENANCE: { nl: "onderhoud", en: "maintenance" },
  REPAIR: { nl: "reparatie", en: "repair" },
  BREAKDOWN: { nl: "een storing", en: "a breakdown" },
  INSTALLATION: { nl: "installatie", en: "installation" },
  INSPECTION: { nl: "keuring", en: "inspection" },
};

/** Labels the customer sees (portal, e-mail). Internal steps are grouped into plain-language stages. */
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

export const serviceUrl = (id: string) => `${env.WEB_ORIGIN}/portal/service/${id}`;

/* ───── Object-level access for technicians ───── */

/** Staff who cannot assign work but are technicians only see requests assigned to them. */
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
  customerId: string;
  deviceId: string | null;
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
  // Link a registered device of this customer when the serial matches (no cross-customer linking).
  let deviceId = r.deviceId;
  if (!deviceId && r.serialNumber) {
    const d = await tx.device.findFirst({ where: { customerId: r.customerId, serialNormalized: normalizeSerial(r.serialNumber), archivedAt: null } });
    deviceId = d?.id ?? null;
  }
  const sr = await tx.serviceRequest.create({
    data: {
      reference, type: r.type, status: "SUBMITTED", priority: r.priority ?? (r.type === "BREAKDOWN" ? "HIGH" : "NORMAL"),
      customerId: r.customerId, deviceId, manufacturerName: r.manufacturerName, modelName: r.modelName, serialNumber: r.serialNumber,
      issueDescription: r.issueDescription, serviceLocation: r.serviceLocation ?? undefined, preferredDate: r.preferredDate, locale: r.locale,
    },
  });
  await tx.serviceStatusHistory.create({ data: { serviceRequestId: sr.id, fromStatus: null, toStatus: "SUBMITTED", note: `Received via ${r.source}`, isInternal: false, actorId: r.actorId } });
  return sr;
}

/* ───── Customer communication ───── */

type SR = { id: string; reference: string; type: string; customerId: string; manufacturerName: string | null; modelName: string | null; serialNumber: string | null; locale: string };

async function customerContact(customerId: string) {
  const c = await prisma.customer.findUniqueOrThrow({ where: { id: customerId }, include: { user: { select: { id: true, firstName: true, locale: true, isActive: true } } } });
  const locale = c.user?.locale ?? c.preferredLocale;
  return { email: c.email, firstName: c.user?.firstName ?? c.name.split(" ")[0] ?? c.name, locale, userId: c.user?.isActive ? c.user.id : null };
}

export async function notifyReceived(sr: SR) {
  const c = await customerContact(sr.customerId);
  const contact = (await getSettingsMap(["business.contact"]))["business.contact"] ?? {};
  const lang = c.locale === "en" ? "en" : "nl";
  await queueEmail({
    to: c.email, templateKey: "service.received", locale: lang, relatedType: "service_request", relatedId: sr.id, idempotencyKey: `service:${sr.id}:received`,
    vars: {
      firstName: c.firstName, reference: sr.reference, typeLabel: TYPE_LABEL[sr.type]![lang],
      deviceName: [sr.manufacturerName, sr.modelName, sr.serialNumber ? `(${sr.serialNumber})` : ""].filter(Boolean).join(" ") || "—",
      emergencyPhone: contact.emergencyPhone ?? "", actionUrl: c.userId ? serviceUrl(sr.id) : "",
    },
  });
}

export async function notifyUpdate(sr: SR, status: string, note: string, key: string) {
  const c = await customerContact(sr.customerId);
  if (c.userId) await prisma.notification.create({ data: { userId: c.userId, kind: "service.update", payload: { serviceRequestId: sr.id, reference: sr.reference, status, note } } });
  await queueEmail({
    to: c.email, templateKey: "service.update", locale: c.locale, relatedType: "service_request", relatedId: sr.id, idempotencyKey: key,
    vars: { firstName: c.firstName, reference: sr.reference, statusLabel: statusLabel(status, c.locale), note, actionUrl: c.userId ? serviceUrl(sr.id) : "" },
  });
}

export async function notifyAppointment(sr: SR & { serviceLocation: unknown }, startsAt: Date, endsAt: Date, note: string, key: string) {
  const c = await customerContact(sr.customerId);
  const lang = c.locale === "en" ? "en" : "nl";
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleString(lang === "en" ? "en-GB" : "nl-NL", { ...o, timeZone: "Europe/Amsterdam" });
  const when = `${fmt(startsAt, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, ${fmt(startsAt, { hour: "2-digit", minute: "2-digit" })}–${fmt(endsAt, { hour: "2-digit", minute: "2-digit" })}`;
  const loc = (sr.serviceLocation ?? {}) as Record<string, string>;
  const address = [loc.street, [loc.postalCode, loc.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—";
  if (c.userId) await prisma.notification.create({ data: { userId: c.userId, kind: "service.appointment", payload: { serviceRequestId: sr.id, reference: sr.reference, when } } });
  await queueEmail({
    to: c.email, templateKey: "service.appointment", locale: lang, relatedType: "service_request", relatedId: sr.id, idempotencyKey: key,
    vars: { firstName: c.firstName, reference: sr.reference, when, address, note, actionUrl: c.userId ? serviceUrl(sr.id) : "" },
  });
}

/* ───── Device synchronisation ───── */

/** Keeps the linked device's maintenance status in line with the request. Runs inside the transition transaction. */
export async function syncDevice(tx: Tx, sr: { type: string; deviceId: string | null; nextMaintenanceAt: Date | null; reference: string }, to: string, actorId: string) {
  if (!sr.deviceId) return;
  const device = await tx.device.findUnique({ where: { id: sr.deviceId } });
  if (!device || device.registrationStatus !== "APPROVED") return;
  const working = (sr.type === "BREAKDOWN" && to === "ON_SITE") || (sr.type !== "BREAKDOWN" && to === "IN_PROGRESS");
  if (working) {
    const status = sr.type === "MAINTENANCE" || sr.type === "INSPECTION" ? "UNDER_MAINTENANCE" : "UNDER_REPAIR";
    await setMaintenanceStatus(tx, device, status, actorId, `${sr.reference}: work started`);
    return;
  }
  if (to === DONE_STATUS[workflowFor(sr.type)]) {
    if (sr.type === "MAINTENANCE" || sr.type === "INSPECTION") {
      await completeMaintenance(tx, device, new Date(), sr.nextMaintenanceAt, actorId, `${sr.reference}: ${sr.type.toLowerCase()} completed`);
    } else {
      await setMaintenanceStatus(tx, device, device.nextMaintenanceAt && device.nextMaintenanceAt.getTime() < Date.now() + 14 * 86_400_000 ? "MAINTENANCE_DUE" : "OK", actorId, `${sr.reference}: resolved`);
    }
  }
}

/** Releases replacement units reserved for a breakdown. */
export async function releaseReplacements(tx: Tx, serviceRequestId: string, reference: string, actorId: string) {
  const open = await tx.equipmentReservation.findMany({ where: { sourceType: "SERVICE_REPLACEMENT", sourceId: serviceRequestId, releasedAt: null } });
  for (const r of open) {
    await tx.equipmentReservation.update({ where: { id: r.id }, data: { releasedAt: new Date() } });
    await tx.stockMovement.create({ data: { unitId: r.unitId, type: "RELEASE", reference, actorId } });
  }
}
