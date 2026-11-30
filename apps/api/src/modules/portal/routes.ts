// Customer portal API (spec §17–18). Every query is scoped to the signed-in customer and the
// organizations they belong to; anything outside that scope answers 404 (no existence leak).
import { Router, type Request } from "express";
import argon2 from "argon2";
import QRCode from "qrcode";
import { z } from "zod";
import { normalizeSerial } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { env } from "../../core/env.js";
import { ah, AppError, badRequest, conflict, forbidden, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { randomToken } from "../../core/crypto.js";
import { audit } from "../../core/audit.js";
import { queueEmail } from "../../core/mail.js";
import { nextReference } from "../../core/reference.js";
import { getSettingsMap } from "../settings/service.js";
import { canManageDevice, deviceVisibility, portalScope, recordStatus, type PortalScope } from "../devices/service.js";
import { ensureCustomer, issueToken, portalLink } from "./accounts.js";

export const portalRouter = Router();

const scopeOf = async (req: Request): Promise<PortalScope> => {
  const s = await portalScope(req.auth!.user.id);
  if (!s.customerId) {
    // Accounts verified before the customer link existed: create it now.
    const c = await prisma.$transaction((tx) => ensureCustomer(tx, req.auth!.user.id));
    s.customerId = c.id;
  }
  return s;
};

export const qrUrl = (token: string) => `${env.WEB_ORIGIN}/d/${token}`;
const optionalDate = z.union([z.literal(""), z.iso.date()]).nullable().optional().transform((v) => (v ? new Date(v) : null));
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => v || null);

/* ───── Overview ───── */

portalRouter.get(
  "/overview",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const vis = deviceVisibility(s);
    const soon = new Date(Date.now() + 60 * 86_400_000);
    const [total, byReg, due, upcoming, unread, orgs, features] = await Promise.all([
      prisma.device.count({ where: vis }),
      prisma.device.groupBy({ by: ["registrationStatus"], where: vis, _count: true }),
      prisma.device.count({ where: { ...vis, maintenanceStatus: { in: ["MAINTENANCE_DUE"] } } }),
      prisma.maintenanceSchedule.findMany({
        where: { completedAt: null, dueAt: { lte: soon }, device: { ...vis, registrationStatus: "APPROVED" } },
        orderBy: { dueAt: "asc" }, take: 6,
        include: { device: { select: { id: true, manufacturerName: true, modelName: true, serialNumber: true } } },
      }),
      prisma.notification.count({ where: { userId: s.userId, readAt: null } }),
      prisma.organization.findMany({ where: { id: { in: s.orgIds } }, select: { id: true, name: true } }),
      getSettingsMap(["features", "business.contact"]),
    ]);
    res.json({
      devices: { total, byRegistration: Object.fromEntries(byReg.map((r) => [r.registrationStatus, r._count])), maintenanceDue: due },
      upcoming: upcoming.map((u) => ({ id: u.id, kind: u.kind, dueAt: u.dueAt, device: u.device })),
      unreadNotifications: unread,
      organizations: orgs.map((o) => ({ ...o, isAdmin: s.adminOrgIds.includes(o.id) })),
      features: { deviceRegistration: Boolean(features.features?.deviceRegistration) },
      contact: features["business.contact"] ?? {},
    });
  }),
);

/* ───── Profile ───── */

portalRouter.get(
  "/profile",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const [user, customer] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: s.userId }, select: { email: true, firstName: true, lastName: true, phone: true, locale: true, marketingOptIn: true, createdAt: true } }),
      prisma.customer.findUniqueOrThrow({ where: { id: s.customerId! }, select: { street: true, postalCode: true, city: true, country: true } }),
    ]);
    res.json({ ...user, address: customer });
  }),
);

portalRouter.put(
  "/profile",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const b = parseBody(z.object({
      firstName: z.string().trim().min(1).max(80),
      lastName: z.string().trim().min(1).max(80),
      phone: z.string().trim().max(40).regex(/^[+0-9 ()-]*$/, "Enter a valid phone number"),
      locale: z.enum(["nl", "en"]),
      marketingOptIn: z.boolean(),
      address: z.object({ street: z.string().trim().max(160), postalCode: z.string().trim().max(12), city: z.string().trim().max(80), country: z.string().trim().length(2).or(z.literal("")) }),
    }), req);
    const before = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
    await prisma.$transaction([
      prisma.user.update({ where: { id: s.userId }, data: { firstName: b.firstName, lastName: b.lastName, phone: b.phone || null, locale: b.locale, marketingOptIn: b.marketingOptIn } }),
      prisma.customer.update({
        where: { id: s.customerId! },
        data: { name: `${b.firstName} ${b.lastName}`, phone: b.phone || null, preferredLocale: b.locale, street: b.address.street || null, postalCode: b.address.postalCode || null, city: b.address.city || null, country: b.address.country ? b.address.country.toUpperCase() : null },
      }),
      ...(before.marketingOptIn !== b.marketingOptIn ? [prisma.consentRecord.create({ data: { subjectKey: s.userId, purpose: "MARKETING", granted: b.marketingOptIn, policyVersion: "portal-profile" } })] : []),
    ]);
    await audit(req, "portal.profile_update", "user", s.userId);
    res.json({ ok: true });
  }),
);

/* ───── Notifications ───── */

portalRouter.get(
  "/notifications",
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ unread: z.enum(["1"]).optional() }), req);
    const where = { userId: req.auth!.user.id, ...(f.unread ? { readAt: null } : {}) };
    const [total, items] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    ]);
    res.json(paged(items, total, f.page, f.pageSize));
  }),
);

portalRouter.post(
  "/notifications/read",
  ah(async (req, res) => {
    const { ids } = parseBody(z.object({ ids: z.array(z.uuid()).max(100).optional() }), req);
    await prisma.notification.updateMany({ where: { userId: req.auth!.user.id, readAt: null, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
    res.json({ ok: true });
  }),
);

/* ───── Device models (for the registration form) ───── */

portalRouter.get(
  "/models",
  ah(async (req, res) => {
    const q = String(req.query.q ?? "").trim().slice(0, 80);
    const locale = req.auth!.user.locale;
    const rows = await prisma.product.findMany({
      where: {
        deletedAt: null,
        translations: { some: { status: "PUBLISHED", ...(q ? { name: { contains: q, mode: "insensitive" } } : {}) } },
      },
      take: 20,
      select: { id: true, manufacturer: { select: { name: true } }, translations: { where: { status: "PUBLISHED" }, select: { locale: true, name: true } } },
    });
    const manufacturers = await prisma.manufacturer.findMany({ select: { name: true }, orderBy: { name: "asc" } });
    res.json({
      models: rows.map((p) => ({ id: p.id, manufacturer: p.manufacturer?.name ?? "", name: (p.translations.find((t) => t.locale === locale) ?? p.translations[0])?.name ?? "" })),
      manufacturers: manufacturers.map((m) => m.name),
    });
  }),
);

/* ───── Devices ───── */

const DEVICE_LIST_SELECT = {
  id: true, reference: true, manufacturerName: true, modelName: true, serialNumber: true, ownershipType: true,
  registrationStatus: true, operationalStatus: true, maintenanceStatus: true, nextMaintenanceAt: true, warrantyUntil: true, createdAt: true,
  organization: { select: { id: true, name: true } }, location: { select: { id: true, name: true } }, department: { select: { id: true, name: true } },
} as const;

portalRouter.get(
  "/devices",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const f = parseQuery(pagination.extend({
      registration: z.enum(["SUBMITTED", "VERIFICATION_PENDING", "CORRECTION_REQUESTED", "APPROVED", "REJECTED"]).optional(),
      maintenance: z.enum(["OK", "MAINTENANCE_DUE", "UNDER_MAINTENANCE", "UNDER_REPAIR"]).optional(),
      organizationId: z.uuid().optional(),
    }), req);
    const where = {
      AND: [
        deviceVisibility(s),
        ...(f.registration ? [{ registrationStatus: f.registration }] : []),
        ...(f.maintenance ? [{ maintenanceStatus: f.maintenance }] : []),
        ...(f.organizationId ? [{ organizationId: f.organizationId }] : []),
        ...(f.q ? [{ OR: [
          { serialNumber: { contains: f.q, mode: "insensitive" as const } }, { modelName: { contains: f.q, mode: "insensitive" as const } },
          { manufacturerName: { contains: f.q, mode: "insensitive" as const } }, { assetReference: { contains: f.q, mode: "insensitive" as const } },
          { reference: { contains: f.q, mode: "insensitive" as const } },
        ] }] : []),
      ],
    };
    const [total, items] = await Promise.all([
      prisma.device.count({ where }),
      prisma.device.findMany({ where, select: DEVICE_LIST_SELECT, orderBy: [{ createdAt: "desc" }], skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    ]);
    res.json(paged(items, total, f.page, f.pageSize));
  }),
);

const deviceInput = z.object({
  productId: z.uuid().nullable().optional(),
  manufacturerName: z.string().trim().min(1, "Enter the manufacturer").max(120),
  modelName: z.string().trim().min(1, "Enter the model").max(160),
  serialNumber: z.string().trim().min(2, "Enter the serial number").max(80),
  udi: optionalText(120),
  assetReference: optionalText(80),
  ownershipType: z.enum(["OWNED", "RENTED", "LEASED", "LOANED"]),
  supplier: optionalText(160),
  purchaseDate: optionalDate,
  installationDate: optionalDate,
  warrantyUntil: optionalDate,
  organizationId: z.uuid().nullable().optional(),
  locationId: z.uuid().nullable().optional(),
  departmentId: z.uuid().nullable().optional(),
  customerNotes: optionalText(2000),
});

async function validatePlacement(s: PortalScope, b: z.infer<typeof deviceInput>) {
  if (b.productId && !(await prisma.product.findFirst({ where: { id: b.productId, deletedAt: null } }))) throw badRequest("Unknown product");
  if (!b.organizationId) {
    if (b.locationId || b.departmentId) throw badRequest("A location or department requires an organization");
    return;
  }
  if (!s.orgIds.includes(b.organizationId)) throw forbidden("You are not a member of this organization");
  if (b.locationId && !(await prisma.organizationLocation.findFirst({ where: { id: b.locationId, organizationId: b.organizationId } }))) throw badRequest("Unknown location");
  if (b.departmentId && !(await prisma.department.findFirst({ where: { id: b.departmentId, organizationId: b.organizationId } }))) throw badRequest("Unknown department");
}

const duplicateSerial = () => new AppError(409, "DUPLICATE_SERIAL", "A device with this manufacturer and serial number is already registered. Please contact customer service if this is your device.");

async function assertNoDuplicate(manufacturerName: string, serial: string, exceptId?: string) {
  const dup = await prisma.device.findFirst({ where: { manufacturerName: { equals: manufacturerName, mode: "insensitive" }, serialNormalized: normalizeSerial(serial), ...(exceptId ? { NOT: { id: exceptId } } : {}) } });
  if (dup) throw duplicateSerial();
}

portalRouter.post(
  "/devices",
  ah(async (req, res) => {
    const features = (await getSettingsMap(["features"])).features ?? {};
    if (!features.deviceRegistration) throw new AppError(403, "FEATURE_DISABLED", "Online device registration is not available yet. Please contact customer service.");
    const s = await scopeOf(req);
    const b = parseBody(deviceInput, req);
    await validatePlacement(s, b);
    await assertNoDuplicate(b.manufacturerName, b.serialNumber);
    const device = await prisma.$transaction(async (tx) => {
      const reference = await nextReference(tx, "DEV");
      const d = await tx.device.create({
        data: {
          ...b, reference, productId: b.productId ?? null, organizationId: b.organizationId ?? null, locationId: b.locationId ?? null, departmentId: b.departmentId ?? null,
          customerId: s.customerId!, serialNormalized: normalizeSerial(b.serialNumber), registrationStatus: "SUBMITTED", operationalStatus: "REGISTERED",
        },
      });
      await recordStatus(tx, d.id, "registration", null, "SUBMITTED", s.userId);
      return d;
    }).catch((e) => { if ((e as { code?: string }).code === "P2002") throw duplicateSerial(); throw e; });
    await audit(req, "portal.device_register", "device", device.id);
    res.status(201).json({ id: device.id, reference: device.reference });
  }),
);

async function visibleDevice(s: PortalScope, id: string) {
  const d = await prisma.device.findFirst({ where: { AND: [{ id }, deviceVisibility(s)] }, include: { organization: { select: { id: true, name: true } }, location: true, department: true } });
  if (!d) throw notFound("Device");
  return d;
}

portalRouter.get(
  "/devices/:id",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const d = await visibleDevice(s, uuidParam(req));
    const [history, schedules] = await Promise.all([
      prisma.deviceStatusHistory.findMany({ where: { deviceId: d.id }, orderBy: { createdAt: "desc" }, take: 50 }),
      prisma.maintenanceSchedule.findMany({ where: { deviceId: d.id }, orderBy: { dueAt: "desc" }, take: 20 }),
    ]);
    const actorIds = [...new Set(history.map((h) => h.actorId).filter(Boolean))] as string[];
    const actors = await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, type: true, firstName: true, lastName: true } });
    const actorName = (id: string | null) => {
      const a = actors.find((x) => x.id === id);
      if (!a) return "Fermeditech";
      return a.type === "STAFF" ? "Fermeditech" : `${a.firstName} ${a.lastName}`; // staff names are not exposed
    };
    const { qrToken, serialNormalized, assignedTechnicianId, ...rest } = d;
    void serialNormalized; void assignedTechnicianId;
    res.json({
      ...rest,
      qrUrl: qrToken && d.registrationStatus === "APPROVED" ? qrUrl(qrToken) : null,
      canEdit: canManageDevice(s, d) && ["SUBMITTED", "CORRECTION_REQUESTED"].includes(d.registrationStatus),
      canManage: canManageDevice(s, d),
      history: history.map((h) => ({ id: h.id, field: h.field, fromValue: h.fromValue, toValue: h.toValue, note: h.note, createdAt: h.createdAt, actor: actorName(h.actorId) })),
      schedules: schedules.map((x) => ({ id: x.id, kind: x.kind, dueAt: x.dueAt, completedAt: x.completedAt })),
    });
  }),
);

portalRouter.put(
  "/devices/:id",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const d = await visibleDevice(s, uuidParam(req));
    if (!canManageDevice(s, d)) throw forbidden();
    if (!["SUBMITTED", "CORRECTION_REQUESTED"].includes(d.registrationStatus)) throw conflict("This registration has been processed and can no longer be changed. Contact customer service for corrections.");
    const b = parseBody(deviceInput, req);
    await validatePlacement(s, b);
    await assertNoDuplicate(b.manufacturerName, b.serialNumber, d.id);
    await prisma.$transaction(async (tx) => {
      await tx.device.update({
        where: { id: d.id },
        data: { ...b, productId: b.productId ?? null, organizationId: b.organizationId ?? null, locationId: b.locationId ?? null, departmentId: b.departmentId ?? null, serialNormalized: normalizeSerial(b.serialNumber), registrationStatus: "SUBMITTED" },
      });
      await recordStatus(tx, d.id, "registration", d.registrationStatus, "SUBMITTED", s.userId, d.registrationStatus === "CORRECTION_REQUESTED" ? "Corrected by customer" : null);
    }).catch((e) => { if ((e as { code?: string }).code === "P2002") throw duplicateSerial(); throw e; });
    await audit(req, "portal.device_update", "device", d.id);
    res.json({ ok: true });
  }),
);

portalRouter.get(
  "/devices/:id/qr",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const d = await visibleDevice(s, uuidParam(req));
    if (d.registrationStatus !== "APPROVED" || !d.qrToken) throw notFound("QR code");
    const url = qrUrl(d.qrToken);
    res.json({ url, dataUrl: await QRCode.toDataURL(url, { margin: 1, width: 360, errorCorrectionLevel: "M" }) });
  }),
);

/* ───── Organizations ───── */

portalRouter.get(
  "/organizations",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const orgs = await prisma.organization.findMany({
      where: { id: { in: s.orgIds } },
      select: { id: true, name: true, type: true, _count: { select: { devices: { where: { archivedAt: null } }, members: true, locations: true } } },
      orderBy: { name: "asc" },
    });
    res.json({ items: orgs.map((o) => ({ ...o, isAdmin: s.adminOrgIds.includes(o.id) })) });
  }),
);

function orgAccess(s: PortalScope, orgId: string, admin = false) {
  if (!s.orgIds.includes(orgId)) throw notFound("Organization");
  if (admin && !s.adminOrgIds.includes(orgId)) throw forbidden("Only organization administrators can do this");
}

portalRouter.get(
  "/organizations/:id",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const id = uuidParam(req);
    orgAccess(s, id);
    const isAdmin = s.adminOrgIds.includes(id);
    const o = await prisma.organization.findUniqueOrThrow({
      where: { id },
      include: {
        locations: { orderBy: { name: "asc" }, include: { _count: { select: { devices: { where: { archivedAt: null } } } } } },
        departments: { orderBy: { name: "asc" }, include: { _count: { select: { devices: { where: { archivedAt: null } } } } } },
        members: { include: { user: { select: { id: true, email: true, firstName: true, lastName: true, emailVerifiedAt: true, lastLoginAt: true } } }, orderBy: { createdAt: "asc" } },
      },
    });
    res.json({
      id: o.id, name: o.name, type: o.type, email: o.email, phone: o.phone, isAdmin,
      locations: o.locations.map((l) => ({ id: l.id, name: l.name, street: l.street, postalCode: l.postalCode, city: l.city, country: l.country, devices: l._count.devices })),
      departments: o.departments.map((d) => ({ id: d.id, name: d.name, locationId: d.locationId, devices: d._count.devices })),
      members: o.members.map((m) => ({
        userId: m.user.id, firstName: m.user.firstName, lastName: m.user.lastName, role: m.role,
        // Contact details and status only for administrators.
        ...(isAdmin ? { email: m.user.email, status: m.user.emailVerifiedAt ? "ACTIVE" : "INVITED", lastLoginAt: m.user.lastLoginAt } : {}),
        isYou: m.user.id === s.userId,
      })),
    });
  }),
);

const locationInput = z.object({
  name: z.string().trim().min(1).max(120), street: z.string().trim().min(1).max(160), postalCode: z.string().trim().min(1).max(12),
  city: z.string().trim().min(1).max(80), country: z.string().trim().length(2).default("NL"),
});

portalRouter.post(
  "/organizations/:id/locations",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const id = uuidParam(req);
    orgAccess(s, id, true);
    const b = parseBody(locationInput, req);
    const l = await prisma.organizationLocation.create({ data: { ...b, country: b.country.toUpperCase(), organizationId: id } });
    await audit(req, "portal.location_create", "organization", id, { locationId: l.id });
    res.status(201).json(l);
  }),
);

portalRouter.put(
  "/organizations/:id/locations/:locationId",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const id = uuidParam(req);
    const locationId = uuidParam(req, "locationId");
    orgAccess(s, id, true);
    const b = parseBody(locationInput, req);
    const r = await prisma.organizationLocation.updateMany({ where: { id: locationId, organizationId: id }, data: { ...b, country: b.country.toUpperCase() } });
    if (!r.count) throw notFound("Location");
    await audit(req, "portal.location_update", "organization", id, { locationId });
    res.json({ ok: true });
  }),
);

portalRouter.delete(
  "/organizations/:id/locations/:locationId",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const id = uuidParam(req);
    const locationId = uuidParam(req, "locationId");
    orgAccess(s, id, true);
    if (await prisma.device.count({ where: { locationId, archivedAt: null } })) throw conflict("Move the devices at this location first");
    const r = await prisma.organizationLocation.deleteMany({ where: { id: locationId, organizationId: id } });
    if (!r.count) throw notFound("Location");
    await audit(req, "portal.location_delete", "organization", id, { locationId });
    res.status(204).end();
  }),
);

portalRouter.post(
  "/organizations/:id/departments",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const id = uuidParam(req);
    orgAccess(s, id, true);
    const b = parseBody(z.object({ name: z.string().trim().min(1).max(120), locationId: z.uuid().nullable().default(null) }), req);
    if (b.locationId && !(await prisma.organizationLocation.findFirst({ where: { id: b.locationId, organizationId: id } }))) throw badRequest("Unknown location");
    const d = await prisma.department.create({ data: { ...b, organizationId: id } });
    await audit(req, "portal.department_create", "organization", id, { departmentId: d.id });
    res.status(201).json(d);
  }),
);

portalRouter.delete(
  "/organizations/:id/departments/:departmentId",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const id = uuidParam(req);
    const departmentId = uuidParam(req, "departmentId");
    orgAccess(s, id, true);
    if (await prisma.device.count({ where: { departmentId, archivedAt: null } })) throw conflict("Move the devices in this department first");
    const r = await prisma.department.deleteMany({ where: { id: departmentId, organizationId: id } });
    if (!r.count) throw notFound("Department");
    await audit(req, "portal.department_delete", "organization", id, { departmentId });
    res.status(204).end();
  }),
);

/** Adds a member. New addresses get an invitation; existing customer accounts are added directly. */
export async function addOrganizationMember(orgId: string, b: { email: string; firstName: string; lastName: string; role: "ORG_ADMIN" | "ORG_STAFF"; locale: string }, inviterName: string) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
  const email = b.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && existing.type !== "CUSTOMER") throw conflict("This address belongs to a staff account and cannot join a customer organization");
  if (existing) {
    if (await prisma.organizationUser.findUnique({ where: { organizationId_userId: { organizationId: orgId, userId: existing.id } } })) throw conflict("This person is already a member");
    await prisma.organizationUser.create({ data: { organizationId: orgId, userId: existing.id, role: b.role } });
    await prisma.notification.create({ data: { userId: existing.id, kind: "org.added", payload: { organizationId: orgId, organizationName: org.name, inviterName } } });
    if (!existing.emailVerifiedAt) {
      const token = await issueToken(prisma, existing.id, "ORG_INVITE");
      await queueEmail({ to: email, templateKey: "org.invite", locale: existing.locale, relatedType: "organization", relatedId: orgId, vars: { inviterName, organizationName: org.name, actionUrl: portalLink(`/invite?token=${token}`) } });
    }
    return { userId: existing.id, invited: !existing.emailVerifiedAt };
  }
  const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
  const user = await prisma.user.create({
    data: {
      email, type: "CUSTOMER", firstName: b.firstName, lastName: b.lastName, locale: b.locale,
      passwordHash: await argon2.hash(randomToken()), // unusable until the invitee chooses a password
      roles: { create: { roleId: role.id } },
      memberships: { create: { organizationId: orgId, role: b.role } },
    },
  });
  const token = await issueToken(prisma, user.id, "ORG_INVITE");
  await queueEmail({ to: email, templateKey: "org.invite", locale: b.locale, relatedType: "organization", relatedId: orgId, vars: { inviterName, organizationName: org.name, actionUrl: portalLink(`/invite?token=${token}`) } });
  return { userId: user.id, invited: true };
}

export async function assertNotLastAdmin(orgId: string, userId: string) {
  const admins = await prisma.organizationUser.findMany({ where: { organizationId: orgId, role: "ORG_ADMIN" } });
  if (admins.length === 1 && admins[0]!.userId === userId) throw conflict("An organization needs at least one administrator");
}

const memberInput = z.object({
  email: z.email("Enter a valid e-mail address").max(200),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  role: z.enum(["ORG_ADMIN", "ORG_STAFF"]),
  locale: z.enum(["nl", "en"]).default("nl"),
});

portalRouter.post(
  "/organizations/:id/members",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const id = uuidParam(req);
    orgAccess(s, id, true);
    const b = parseBody(memberInput, req);
    const r = await addOrganizationMember(id, b, `${req.auth!.user.firstName} ${req.auth!.user.lastName}`);
    await audit(req, "portal.member_add", "organization", id, { userId: r.userId, role: b.role });
    res.status(201).json(r);
  }),
);

portalRouter.put(
  "/organizations/:id/members/:userId",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const id = uuidParam(req);
    const userId = uuidParam(req, "userId");
    orgAccess(s, id, true);
    const { role } = parseBody(z.object({ role: z.enum(["ORG_ADMIN", "ORG_STAFF"]) }), req);
    if (role === "ORG_STAFF") await assertNotLastAdmin(id, userId);
    const r = await prisma.organizationUser.updateMany({ where: { organizationId: id, userId }, data: { role } });
    if (!r.count) throw notFound("Member");
    await audit(req, "portal.member_role", "organization", id, { userId, role });
    res.json({ ok: true });
  }),
);

portalRouter.delete(
  "/organizations/:id/members/:userId",
  ah(async (req, res) => {
    const s = await scopeOf(req);
    const id = uuidParam(req);
    const userId = uuidParam(req, "userId");
    // Admins remove anyone; any member may leave.
    orgAccess(s, id, userId !== s.userId);
    await assertNotLastAdmin(id, userId);
    const r = await prisma.organizationUser.deleteMany({ where: { organizationId: id, userId } });
    if (!r.count) throw notFound("Member");
    await audit(req, "portal.member_remove", "organization", id, { userId });
    res.status(204).end();
  }),
);
