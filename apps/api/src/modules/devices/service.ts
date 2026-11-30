// Customer devices (spec §17): access scope, maintenance schedules, reminders and notifications.
import { prisma, type Tx } from "../../core/db.js";
import { env } from "../../core/env.js";
import { queueEmail } from "../../core/mail.js";
import { REMINDER_KIND_LABEL } from "../email/templates.js";

type Db = Tx | typeof prisma;
const DAY = 86_400_000;

export const portalUrl = (path: string) => `${env.WEB_ORIGIN}/portal${path}`;
export const deviceName = (d: { manufacturerName: string; modelName: string }) => `${d.manufacturerName} ${d.modelName}`.trim();
export const fmtDay = (d: Date, locale: string) =>
  d.toLocaleDateString(locale === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });
const dayOnly = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/* ───── Portal scope (object-level access, docs/04 §3) ───── */

export interface PortalScope {
  userId: string;
  customerId: string | null;
  orgIds: string[];
  adminOrgIds: string[];
}

export async function portalScope(userId: string): Promise<PortalScope> {
  const [customer, memberships] = await Promise.all([
    prisma.customer.findUnique({ where: { userId }, select: { id: true } }),
    prisma.organizationUser.findMany({ where: { userId, organization: { isActive: true, deletedAt: null } }, select: { organizationId: true, role: true } }),
  ]);
  return {
    userId,
    customerId: customer?.id ?? null,
    orgIds: memberships.map((m) => m.organizationId),
    adminOrgIds: memberships.filter((m) => m.role === "ORG_ADMIN").map((m) => m.organizationId),
  };
}

/** Prisma filter: devices the portal user may see — their personal devices and those of their organizations.
 *  A member who leaves an organization loses access to its devices, including ones they registered. */
export function deviceVisibility(s: PortalScope) {
  return {
    archivedAt: null,
    OR: [
      ...(s.customerId ? [{ customerId: s.customerId, organizationId: null }] : []),
      ...(s.orgIds.length ? [{ organizationId: { in: s.orgIds } }] : []),
      { id: "00000000-0000-0000-0000-000000000000" }, // never matches; keeps OR non-empty
    ],
  };
}

/** Owner of a personal device, the registering member, or an admin of the owning organization. */
export function canManageDevice(s: PortalScope, d: { customerId: string; organizationId: string | null }) {
  if (d.organizationId) return s.adminOrgIds.includes(d.organizationId) || (d.customerId === s.customerId && s.orgIds.includes(d.organizationId));
  return d.customerId === s.customerId;
}

/* ───── Status history ───── */

export async function recordStatus(db: Db, deviceId: string, field: "registration" | "operational" | "maintenance", from: string | null, to: string, actorId: string | null, note?: string | null) {
  if (from === to) return;
  await db.deviceStatusHistory.create({ data: { deviceId, field, fromValue: from, toValue: to, actorId, note: note || null } });
}

/* ───── Schedules ───── */

/** Keeps one open MAINTENANCE and one open WARRANTY_EXPIRY schedule in line with the device dates. */
export async function syncSchedules(db: Db, device: { id: string; nextMaintenanceAt: Date | null; warrantyUntil: Date | null; maintenanceIntervalMonths: number | null }) {
  const wanted: { kind: string; dueAt: Date | null; intervalMonths: number | null }[] = [
    { kind: "MAINTENANCE", dueAt: device.nextMaintenanceAt, intervalMonths: device.maintenanceIntervalMonths },
    { kind: "WARRANTY_EXPIRY", dueAt: device.warrantyUntil, intervalMonths: null },
  ];
  for (const w of wanted) {
    const open = await db.maintenanceSchedule.findMany({ where: { deviceId: device.id, kind: w.kind, completedAt: null } });
    const keep = w.dueAt ? open.find((o) => o.dueAt.getTime() === dayOnly(w.dueAt!).getTime()) : undefined;
    const stale = open.filter((o) => o !== keep).map((o) => o.id);
    if (stale.length) await db.maintenanceSchedule.deleteMany({ where: { id: { in: stale } } });
    if (w.dueAt && !keep) await db.maintenanceSchedule.create({ data: { deviceId: device.id, kind: w.kind, dueAt: dayOnly(w.dueAt), intervalMonths: w.intervalMonths } });
    else if (keep && keep.intervalMonths !== w.intervalMonths) await db.maintenanceSchedule.update({ where: { id: keep.id }, data: { intervalMonths: w.intervalMonths } });
  }
}

export function addMonths(d: Date, months: number) {
  const r = new Date(d);
  r.setUTCMonth(r.getUTCMonth() + months);
  return r;
}

/* ───── Recipients & notifications ───── */

export interface Recipient { userId: string; email: string; firstName: string; locale: string }

/** Verified portal users responsible for a device: the registering customer and the organization's admins. */
export async function deviceRecipients(device: { customerId: string; organizationId: string | null }): Promise<Recipient[]> {
  const users = await prisma.user.findMany({
    where: {
      type: "CUSTOMER", isActive: true, deletedAt: null, emailVerifiedAt: { not: null },
      OR: [
        { customer: { id: device.customerId } },
        ...(device.organizationId ? [{ memberships: { some: { organizationId: device.organizationId, role: "ORG_ADMIN" as const } } }] : []),
      ],
    },
    select: { id: true, email: true, firstName: true, locale: true },
  });
  return users.map((u) => ({ userId: u.id, email: u.email, firstName: u.firstName, locale: u.locale }));
}

/** In-portal notification plus e-mail to each recipient. */
export async function notifyDevice(
  device: { id: string; customerId: string; organizationId: string | null; manufacturerName: string; modelName: string; serialNumber: string; reference: string | null },
  templateKey: string,
  kind: string,
  extra: Record<string, string> = {},
  idempotencyBase?: string,
  recipients?: Recipient[],
) {
  const list = recipients ?? (await deviceRecipients(device));
  for (const r of list) {
    await prisma.notification.create({ data: { userId: r.userId, kind, payload: { deviceId: device.id, deviceName: deviceName(device), serialNumber: device.serialNumber, ...extra } } });
    await queueEmail({
      to: r.email, templateKey, locale: r.locale, relatedType: "device", relatedId: device.id,
      idempotencyKey: idempotencyBase ? `${idempotencyBase}:${r.userId}` : undefined,
      vars: { firstName: r.firstName, deviceName: deviceName(device), serialNumber: device.serialNumber, reference: device.reference ?? "", actionUrl: portalUrl(`/devices/${device.id}`), ...extra },
    });
  }
}

/* ───── Reminder job (spec §17.6) ───── */

/** Days before the due date at which reminders go out. Only the most relevant stage is sent if the job was down. */
const OFFSETS: Record<string, number[]> = {
  MAINTENANCE: [30, 7, 0],
  INSPECTION: [30, 7, 0],
  WARRANTY_EXPIRY: [60, 14],
  DOCUMENT_EXPIRY: [30, 7],
};
/** A device is flagged "maintenance due" this many days ahead. */
export const DUE_SOON_DAYS = 14;

export async function runReminders(now = new Date()) {
  const today = dayOnly(now);
  let sent = 0;

  // 1. Maintenance status: flag devices that are due soon or overdue.
  const dueSoon = await prisma.device.findMany({
    where: { registrationStatus: "APPROVED", operationalStatus: "ACTIVE", maintenanceStatus: "OK", nextMaintenanceAt: { lte: new Date(today.getTime() + DUE_SOON_DAYS * DAY) } },
    select: { id: true },
  });
  for (const d of dueSoon) {
    await prisma.$transaction(async (tx) => {
      await tx.device.update({ where: { id: d.id }, data: { maintenanceStatus: "MAINTENANCE_DUE" } });
      await recordStatus(tx, d.id, "maintenance", "OK", "MAINTENANCE_DUE", null, "Automatic: maintenance date approaching");
    });
  }

  // 2. Reminders for open schedules.
  const horizon = new Date(today.getTime() + 61 * DAY);
  const schedules = await prisma.maintenanceSchedule.findMany({
    where: { completedAt: null, dueAt: { lte: horizon, gte: new Date(today.getTime() - 7 * DAY) }, device: { registrationStatus: "APPROVED", operationalStatus: { in: ["ACTIVE", "UNAVAILABLE"] }, archivedAt: null } },
    include: { device: true },
  });
  for (const s of schedules) {
    const daysUntil = Math.round((s.dueAt.getTime() - today.getTime()) / DAY);
    const stage = [...(OFFSETS[s.kind] ?? [])].sort((a, b) => a - b).find((o) => daysUntil <= o);
    if (stage === undefined) continue;
    const dedupeKey = `reminder:${s.id}:${s.dueAt.toISOString().slice(0, 10)}:${stage}`;
    const claimed = await prisma.reminderDispatch.createMany({ data: [{ dedupeKey }], skipDuplicates: true });
    if (!claimed.count) continue;
    const recipients = await deviceRecipients(s.device);
    for (const r of recipients) {
      const label = REMINDER_KIND_LABEL[s.kind] ?? { nl: s.kind, en: s.kind };
      await notifyDevice(s.device, "device.reminder", `reminder.${s.kind.toLowerCase()}`, {
        kindLabel: r.locale === "en" ? label.en : label.nl,
        dueDate: fmtDay(s.dueAt, r.locale),
        dueAt: s.dueAt.toISOString().slice(0, 10),
      }, dedupeKey, [r]);
      sent++;
    }
  }
  return { flagged: dueSoon.length, sent };
}

/** Records completed maintenance on an approved device: status OK, last/next date, closes due schedules. */
export async function completeMaintenance(
  db: Db,
  device: { id: string; maintenanceStatus: string; maintenanceIntervalMonths: number | null },
  done: Date,
  next: Date | null | undefined,
  actorId: string | null,
  note: string,
) {
  const nextDate = next ?? (device.maintenanceIntervalMonths ? addMonths(done, device.maintenanceIntervalMonths) : null);
  await db.maintenanceSchedule.updateMany({ where: { deviceId: device.id, kind: { in: ["MAINTENANCE", "INSPECTION"] }, completedAt: null, dueAt: { lte: new Date(done.getTime() + 60 * DAY) } }, data: { completedAt: done } });
  const u = await db.device.update({ where: { id: device.id }, data: { maintenanceStatus: "OK", lastMaintenanceAt: done, nextMaintenanceAt: nextDate } });
  await recordStatus(db, device.id, "maintenance", device.maintenanceStatus, "OK", actorId, note);
  await syncSchedules(db, u);
  return u;
}

/** Sets the device maintenance status (with history) unless it already has that value. */
export async function setMaintenanceStatus(db: Db, device: { id: string; maintenanceStatus: string }, to: "OK" | "MAINTENANCE_DUE" | "UNDER_MAINTENANCE" | "UNDER_REPAIR", actorId: string | null, note: string) {
  if (device.maintenanceStatus === to) return;
  await db.device.update({ where: { id: device.id }, data: { maintenanceStatus: to } });
  await recordStatus(db, device.id, "maintenance", device.maintenanceStatus, to, actorId, note);
}
