// Admin: customer devices (spec §17) — registration queue, lifecycle, maintenance, ownership, QR labels.
import { Router } from "express";
import QRCode from "qrcode";
import { z } from "zod";
import { canTransition, normalizeSerial, transitionPermission, type PermissionKey } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, AppError, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { randomToken } from "../../core/crypto.js";
import { nextReference } from "../../core/reference.js";
import { addMonths, notifyDevice, recordStatus, syncSchedules } from "./service.js";
import { qrUrl } from "../portal/routes.js";

export const adminDevicesRouter = Router();

const REG = ["SUBMITTED", "VERIFICATION_PENDING", "CORRECTION_REQUESTED", "APPROVED", "REJECTED"] as const;
const OPS = ["REGISTERED", "ACTIVE", "UNAVAILABLE", "RETIRED", "ARCHIVED"] as const;
const MAINT = ["OK", "MAINTENANCE_DUE", "UNDER_MAINTENANCE", "UNDER_REPAIR"] as const;

adminDevicesRouter.get(
  "/",
  requirePermission("devices.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({
      registration: z.enum(REG).optional(),
      operational: z.enum(OPS).optional(),
      maintenance: z.enum(MAINT).optional(),
      customerId: z.uuid().optional(),
      organizationId: z.uuid().optional(),
      dueWithinDays: z.coerce.number().int().min(0).max(365).optional(),
      archived: z.enum(["1"]).optional(),
    }), req);
    const where = {
      ...(f.archived ? { archivedAt: { not: null } } : { archivedAt: null }),
      ...(f.registration ? { registrationStatus: f.registration } : {}),
      ...(f.operational ? { operationalStatus: f.operational } : {}),
      ...(f.maintenance ? { maintenanceStatus: f.maintenance } : {}),
      ...(f.customerId ? { customerId: f.customerId } : {}),
      ...(f.organizationId ? { organizationId: f.organizationId } : {}),
      ...(f.dueWithinDays !== undefined ? { nextMaintenanceAt: { lte: new Date(Date.now() + f.dueWithinDays * 86_400_000) } } : {}),
      ...(f.q ? { OR: [
        { reference: { contains: f.q, mode: "insensitive" as const } },
        { serialNormalized: { contains: normalizeSerial(f.q) } },
        { modelName: { contains: f.q, mode: "insensitive" as const } },
        { manufacturerName: { contains: f.q, mode: "insensitive" as const } },
        { assetReference: { contains: f.q, mode: "insensitive" as const } },
        { customer: { name: { contains: f.q, mode: "insensitive" as const } } },
        { customer: { email: { contains: f.q, mode: "insensitive" as const } } },
        { organization: { name: { contains: f.q, mode: "insensitive" as const } } },
      ] } : {}),
    };
    const [total, rows, counts] = await Promise.all([
      prisma.device.count({ where }),
      prisma.device.findMany({
        where, skip: (f.page - 1) * f.pageSize, take: f.pageSize,
        orderBy: f.registration && f.registration !== "APPROVED" ? { createdAt: "asc" } : { createdAt: "desc" }, // queues: oldest first
        include: { customer: { select: { id: true, name: true, email: true } }, organization: { select: { id: true, name: true } } },
      }),
      prisma.device.groupBy({ by: ["registrationStatus"], where: { archivedAt: null }, _count: true }),
    ]);
    res.json({
      ...paged(rows.map((d) => ({
        id: d.id, reference: d.reference, manufacturerName: d.manufacturerName, modelName: d.modelName, serialNumber: d.serialNumber,
        registrationStatus: d.registrationStatus, operationalStatus: d.operationalStatus, maintenanceStatus: d.maintenanceStatus,
        nextMaintenanceAt: d.nextMaintenanceAt, createdAt: d.createdAt, customer: d.customer, organization: d.organization,
      })), total, f.page, f.pageSize),
      counts: Object.fromEntries(counts.map((c) => [c.registrationStatus, c._count])),
    });
  }),
);

const optionalDate = z.union([z.literal(""), z.iso.date()]).nullable().optional().transform((v) => (v ? new Date(v) : null));
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => v || null);

const deviceFields = z.object({
  productId: z.uuid().nullable().optional().transform((v) => v ?? null),
  manufacturerName: z.string().trim().min(1).max(120),
  modelName: z.string().trim().min(1).max(160),
  serialNumber: z.string().trim().min(2).max(80),
  udi: optionalText(120),
  assetReference: optionalText(80),
  ownershipType: z.enum(["OWNED", "RENTED", "LEASED", "LOANED"]),
  supplier: optionalText(160),
  purchaseDate: optionalDate,
  installationDate: optionalDate,
  warrantyUntil: optionalDate,
  lastMaintenanceAt: optionalDate,
  nextMaintenanceAt: optionalDate,
  maintenanceIntervalMonths: z.number().int().min(1).max(120).nullable().optional().transform((v) => v ?? null),
  condition: optionalText(200),
  customerNotes: optionalText(2000),
  locationId: z.uuid().nullable().optional().transform((v) => v ?? null),
  departmentId: z.uuid().nullable().optional().transform((v) => v ?? null),
  assignedTechnicianId: z.uuid().nullable().optional().transform((v) => v ?? null),
});

async function validateRefs(b: z.infer<typeof deviceFields>, organizationId: string | null) {
  if (b.productId && !(await prisma.product.findFirst({ where: { id: b.productId, deletedAt: null } }))) throw badRequest("Unknown product");
  if ((b.locationId || b.departmentId) && !organizationId) throw badRequest("Locations and departments belong to an organization");
  if (b.locationId && !(await prisma.organizationLocation.findFirst({ where: { id: b.locationId, organizationId: organizationId! } }))) throw badRequest("Unknown location");
  if (b.departmentId && !(await prisma.department.findFirst({ where: { id: b.departmentId, organizationId: organizationId! } }))) throw badRequest("Unknown department");
  if (b.assignedTechnicianId && !(await prisma.technician.findFirst({ where: { id: b.assignedTechnicianId, isActive: true } }))) throw badRequest("Unknown technician");
}

const duplicateSerial = () => new AppError(409, "DUPLICATE_SERIAL", "A device with this manufacturer and serial number already exists");
async function assertNoDuplicate(manufacturerName: string, serial: string, exceptId?: string) {
  const dup = await prisma.device.findFirst({ where: { manufacturerName: { equals: manufacturerName, mode: "insensitive" }, serialNormalized: normalizeSerial(serial), ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true, reference: true } });
  if (dup) throw new AppError(409, "DUPLICATE_SERIAL", `A device with this manufacturer and serial number already exists (${dup.reference ?? dup.id})`, { id: dup.id });
}

/** Staff registers a device on behalf of a customer; optionally approved straight away. */
adminDevicesRouter.post(
  "/",
  requirePermission("devices.create"),
  ah(async (req, res) => {
    const b = parseBody(deviceFields.extend({ customerId: z.uuid(), organizationId: z.uuid().nullable().default(null), approve: z.boolean().default(false) }), req);
    if (b.approve) assertCan(req, "device_registrations.approve");
    if (!(await prisma.customer.findUnique({ where: { id: b.customerId } }))) throw badRequest("Unknown customer");
    if (b.organizationId && !(await prisma.organization.findUnique({ where: { id: b.organizationId } }))) throw badRequest("Unknown organization");
    await validateRefs(b, b.organizationId);
    await assertNoDuplicate(b.manufacturerName, b.serialNumber);
    const { approve, ...data } = b;
    const actor = req.auth!.user.id;
    const d = await prisma.$transaction(async (tx) => {
      const reference = await nextReference(tx, "DEV");
      const device = await tx.device.create({
        data: {
          ...data, reference, serialNormalized: normalizeSerial(b.serialNumber),
          registrationStatus: approve ? "APPROVED" : "VERIFICATION_PENDING", operationalStatus: approve ? "ACTIVE" : "REGISTERED",
          ...(approve ? { qrToken: randomToken(18), qrIssuedAt: new Date() } : {}),
        },
      });
      await recordStatus(tx, device.id, "registration", null, device.registrationStatus, actor, "Registered by Fermeditech");
      if (approve) await recordStatus(tx, device.id, "operational", "REGISTERED", "ACTIVE", actor);
      await syncSchedules(tx, device);
      return device;
    }).catch((e) => { if ((e as { code?: string }).code === "P2002") throw duplicateSerial(); throw e; });
    await audit(req, "device.create", "device", d.id, { approve });
    res.status(201).json({ id: d.id, reference: d.reference });
  }),
);

adminDevicesRouter.get(
  "/:id",
  requirePermission("devices.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const d = await prisma.device.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, name: true, email: true, phone: true, userId: true } },
        organization: { select: { id: true, name: true, locations: { select: { id: true, name: true, city: true } }, departments: { select: { id: true, name: true } } } },
        location: true, department: true,
        statusHistory: { orderBy: { createdAt: "desc" }, take: 100 },
        ownershipHistory: { orderBy: { createdAt: "desc" } },
        schedules: { orderBy: { dueAt: "desc" }, take: 30 },
        product: { select: { id: true, translations: { select: { locale: true, name: true } } } },
      },
    });
    if (!d) throw notFound("Device");
    const actorIds = [...new Set([...d.statusHistory.map((h) => h.actorId), ...d.ownershipHistory.map((h) => h.actorId)].filter(Boolean))] as string[];
    const customerIds = [...new Set(d.ownershipHistory.flatMap((h) => [h.fromCustomerId, h.toCustomerId]).filter(Boolean))] as string[];
    const [actors, customers, technicians] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, type: true, firstName: true, lastName: true } }),
      prisma.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, name: true } }),
      prisma.technician.findMany({ where: { isActive: true }, include: { user: { select: { firstName: true, lastName: true } } } }),
    ]);
    const actorName = (uid: string | null) => { const a = actors.find((x) => x.id === uid); return a ? `${a.firstName} ${a.lastName}${a.type === "CUSTOMER" ? " (customer)" : ""}` : "System"; };
    await audit(req, "device.view", "device", id);
    res.json({
      ...d,
      qrUrl: d.qrToken ? qrUrl(d.qrToken) : null,
      productName: d.product ? (d.product.translations.find((t) => t.locale === "nl") ?? d.product.translations[0])?.name ?? null : null,
      statusHistory: d.statusHistory.map((h) => ({ ...h, actor: actorName(h.actorId) })),
      ownershipHistory: d.ownershipHistory.map((h) => ({ ...h, actor: actorName(h.actorId), from: customers.find((c) => c.id === h.fromCustomerId)?.name ?? null, to: customers.find((c) => c.id === h.toCustomerId)?.name ?? null })),
      technicians: technicians.map((t) => ({ id: t.id, name: `${t.user.firstName} ${t.user.lastName}`, region: t.region })),
    });
  }),
);

adminDevicesRouter.put(
  "/:id",
  requirePermission("devices.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(deviceFields, req);
    const before = await prisma.device.findUnique({ where: { id } });
    if (!before) throw notFound("Device");
    await validateRefs(b, before.organizationId);
    await assertNoDuplicate(b.manufacturerName, b.serialNumber, id);
    await prisma.$transaction(async (tx) => {
      const d = await tx.device.update({ where: { id }, data: { ...b, serialNormalized: normalizeSerial(b.serialNumber) } });
      // A later maintenance date clears the "due" flag.
      if (before.maintenanceStatus === "MAINTENANCE_DUE" && d.nextMaintenanceAt && d.nextMaintenanceAt.getTime() > Date.now() + 14 * 86_400_000) {
        await tx.device.update({ where: { id }, data: { maintenanceStatus: "OK" } });
        await recordStatus(tx, id, "maintenance", "MAINTENANCE_DUE", "OK", req.auth!.user.id, "Maintenance date moved");
      }
      if (d.registrationStatus === "APPROVED") await syncSchedules(tx, d);
    }).catch((e) => { if ((e as { code?: string }).code === "P2002") throw duplicateSerial(); throw e; });
    await audit(req, "device.update", "device", id, { before: { serialNumber: before.serialNumber, nextMaintenanceAt: before.nextMaintenanceAt, warrantyUntil: before.warrantyUntil }, after: { serialNumber: b.serialNumber, nextMaintenanceAt: b.nextMaintenanceAt, warrantyUntil: b.warrantyUntil } });
    res.json({ ok: true });
  }),
);

adminDevicesRouter.post(
  "/:id/registration",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { to, note } = parseBody(z.object({ to: z.enum(REG), note: z.string().trim().max(2000).default("") }), req);
    assertCan(req, `device_registrations.${transitionPermission("deviceRegistration", to)}` as PermissionKey);
    const d = await prisma.device.findUnique({ where: { id } });
    if (!d) throw notFound("Device");
    if (!canTransition("deviceRegistration", d.registrationStatus, to)) throw conflict(`A registration cannot move from ${d.registrationStatus} to ${to}`);
    if ((to === "CORRECTION_REQUESTED" || to === "REJECTED") && !note) throw badRequest("Explain to the customer what is needed or why (the note is sent to them)");
    const actor = req.auth!.user.id;
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.device.update({
        where: { id },
        data: {
          registrationStatus: to,
          ...(to === "APPROVED" ? { operationalStatus: "ACTIVE", qrToken: d.qrToken ?? randomToken(18), qrIssuedAt: d.qrIssuedAt ?? new Date() } : {}),
        },
      });
      await recordStatus(tx, id, "registration", d.registrationStatus, to, actor, note);
      if (to === "APPROVED") {
        await recordStatus(tx, id, "operational", d.operationalStatus, "ACTIVE", actor);
        await syncSchedules(tx, u);
      }
      return u;
    });
    await audit(req, "device.registration", "device", id, { from: d.registrationStatus, to });
    const template = { APPROVED: "device.approved", CORRECTION_REQUESTED: "device.correction_requested", REJECTED: "device.rejected" }[to as string];
    if (template) await notifyDevice(updated, template, `device.${to.toLowerCase()}`, { note }, `device:${id}:${to}:${Date.now()}`);
    res.json({ ok: true });
  }),
);

adminDevicesRouter.post(
  "/:id/operational",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { to, note } = parseBody(z.object({ to: z.enum(OPS), note: z.string().trim().max(2000).default("") }), req);
    assertCan(req, `devices.${transitionPermission("deviceOperational", to)}` as PermissionKey);
    const d = await prisma.device.findUnique({ where: { id } });
    if (!d) throw notFound("Device");
    if (d.registrationStatus !== "APPROVED" && to !== "ARCHIVED") throw conflict("Approve the registration first");
    if (!canTransition("deviceOperational", d.operationalStatus, to)) throw conflict(`A device cannot move from ${d.operationalStatus} to ${to}`);
    await prisma.$transaction(async (tx) => {
      await tx.device.update({ where: { id }, data: { operationalStatus: to, ...(to === "ARCHIVED" ? { archivedAt: new Date() } : {}) } });
      await recordStatus(tx, id, "operational", d.operationalStatus, to, req.auth!.user.id, note);
      // Retired and archived devices get no more reminders.
      if (to === "RETIRED" || to === "ARCHIVED") await tx.maintenanceSchedule.deleteMany({ where: { deviceId: id, completedAt: null } });
    });
    await audit(req, "device.operational", "device", id, { from: d.operationalStatus, to });
    res.json({ ok: true });
  }),
);

/** Maintenance lifecycle: start maintenance/repair, or record it as completed (which plans the next one). */
adminDevicesRouter.post(
  "/:id/maintenance",
  requirePermission("devices.transition"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({
      action: z.enum(["START_MAINTENANCE", "START_REPAIR", "COMPLETE"]),
      date: z.iso.date().optional(),
      nextMaintenanceAt: z.union([z.literal(""), z.iso.date()]).optional(),
      note: z.string().trim().max(2000).default(""),
    }), req);
    const d = await prisma.device.findUnique({ where: { id } });
    if (!d) throw notFound("Device");
    if (d.registrationStatus !== "APPROVED") throw conflict("Approve the registration first");
    const actor = req.auth!.user.id;
    if (b.action !== "COMPLETE") {
      const to = b.action === "START_REPAIR" ? "UNDER_REPAIR" : "UNDER_MAINTENANCE";
      if (d.maintenanceStatus === to) throw conflict("Already in this state");
      await prisma.$transaction(async (tx) => {
        await tx.device.update({ where: { id }, data: { maintenanceStatus: to } });
        await recordStatus(tx, id, "maintenance", d.maintenanceStatus, to, actor, b.note);
      });
    } else {
      const done = b.date ? new Date(b.date) : new Date();
      if (done.getTime() > Date.now() + 86_400_000) throw badRequest("The completion date cannot be in the future");
      const next = b.nextMaintenanceAt ? new Date(b.nextMaintenanceAt) : d.maintenanceIntervalMonths ? addMonths(done, d.maintenanceIntervalMonths) : null;
      if (next && next <= done) throw badRequest("The next maintenance date must be after the completion date");
      await prisma.$transaction(async (tx) => {
        await tx.maintenanceSchedule.updateMany({ where: { deviceId: id, kind: { in: ["MAINTENANCE", "INSPECTION"] }, completedAt: null, dueAt: { lte: new Date(done.getTime() + 60 * 86_400_000) } }, data: { completedAt: done } });
        const u = await tx.device.update({ where: { id }, data: { maintenanceStatus: "OK", lastMaintenanceAt: done, nextMaintenanceAt: next } });
        await recordStatus(tx, id, "maintenance", d.maintenanceStatus, "OK", actor, b.note || `Maintenance completed on ${b.date ?? done.toISOString().slice(0, 10)}`);
        await syncSchedules(tx, u);
      });
    }
    await audit(req, "device.maintenance", "device", id, { action: b.action });
    res.json({ ok: true });
  }),
);

adminDevicesRouter.post(
  "/:id/transfer",
  requirePermission("devices.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({ customerId: z.uuid(), organizationId: z.uuid().nullable().default(null), reason: z.string().trim().min(1, "Give a reason").max(500) }), req);
    const d = await prisma.device.findUnique({ where: { id } });
    if (!d) throw notFound("Device");
    if (!(await prisma.customer.findUnique({ where: { id: b.customerId } }))) throw badRequest("Unknown customer");
    if (b.organizationId && !(await prisma.organization.findUnique({ where: { id: b.organizationId } }))) throw badRequest("Unknown organization");
    if (d.customerId === b.customerId && d.organizationId === b.organizationId) throw badRequest("The device already belongs to this customer");
    const updated = await prisma.$transaction(async (tx) => {
      await tx.deviceOwnershipHistory.create({ data: { deviceId: id, fromCustomerId: d.customerId, toCustomerId: b.customerId, reason: b.reason, actorId: req.auth!.user.id } });
      // Placement belongs to the old organization, so it is cleared.
      return tx.device.update({ where: { id }, data: { customerId: b.customerId, organizationId: b.organizationId, locationId: null, departmentId: null } });
    });
    await audit(req, "device.transfer", "device", id, { from: d.customerId, to: b.customerId, organizationId: b.organizationId });
    await notifyDevice(updated, "device.transferred", "device.transferred", {}, `device:${id}:transfer:${Date.now()}`);
    res.json({ ok: true });
  }),
);

adminDevicesRouter.post(
  "/:id/qr/regenerate",
  requirePermission("devices.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const d = await prisma.device.findUnique({ where: { id } });
    if (!d) throw notFound("Device");
    if (d.registrationStatus !== "APPROVED") throw conflict("QR codes are issued on approval");
    await prisma.device.update({ where: { id }, data: { qrToken: randomToken(18), qrIssuedAt: new Date() } });
    await audit(req, "device.qr_regenerate", "device", id);
    res.json({ ok: true });
  }),
);

/** Data for a printable label: QR image plus non-sensitive identifiers. */
adminDevicesRouter.get(
  "/:id/label",
  requirePermission("devices.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const d = await prisma.device.findUnique({ where: { id } });
    if (!d) throw notFound("Device");
    if (!d.qrToken || d.registrationStatus !== "APPROVED") throw conflict("QR codes are issued on approval");
    const url = qrUrl(d.qrToken);
    res.json({
      url, dataUrl: await QRCode.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: "M" }),
      reference: d.reference, manufacturerName: d.manufacturerName, modelName: d.modelName, serialNumber: d.serialNumber, assetReference: d.assetReference,
    });
  }),
);
