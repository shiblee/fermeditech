// Admin: CRM customers and organizations (spec §18, §23).
import { Router } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { randomToken } from "../../core/crypto.js";
import { queueEmail } from "../../core/mail.js";
import { issueToken, portalLink } from "../portal/accounts.js";
import { addOrganizationMember, assertNotLastAdmin } from "../portal/routes.js";

export const adminCustomersRouter = Router();
export const adminOrganizationsRouter = Router();

/* ───── Customers ───── */

adminCustomersRouter.get(
  "/",
  requirePermission("customers.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ account: z.enum(["yes", "no"]).optional(), organizationId: z.uuid().optional() }), req);
    const where = {
      anonymizedAt: null,
      ...(f.account === "yes" ? { userId: { not: null } } : f.account === "no" ? { userId: null } : {}),
      ...(f.organizationId ? { OR: [{ organizationId: f.organizationId }, { user: { memberships: { some: { organizationId: f.organizationId } } } }] } : {}),
      ...(f.q ? { AND: [{ OR: [
        { name: { contains: f.q, mode: "insensitive" as const } }, { email: { contains: f.q, mode: "insensitive" as const } },
        { phone: { contains: f.q } }, { city: { contains: f.q, mode: "insensitive" as const } },
      ] }] } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({
        where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize,
        include: { user: { select: { emailVerifiedAt: true, lastLoginAt: true, memberships: { select: { organization: { select: { id: true, name: true } } } } } }, _count: { select: { devices: true, inquiries: true } } },
      }),
    ]);
    res.json(paged(rows.map((c) => ({
      id: c.id, name: c.name, email: c.email, phone: c.phone, city: c.city, createdAt: c.createdAt,
      account: c.userId ? (c.user?.emailVerifiedAt ? "ACTIVE" : "UNVERIFIED") : "NONE", lastLoginAt: c.user?.lastLoginAt ?? null,
      organizations: c.user?.memberships.map((m) => m.organization) ?? [],
      devices: c._count.devices, inquiries: c._count.inquiries,
    })), total, f.page, f.pageSize));
  }),
);

adminCustomersRouter.get(
  "/:id",
  requirePermission("customers.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const c = await prisma.customer.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, email: true, emailVerifiedAt: true, lastLoginAt: true, isActive: true, locale: true, marketingOptIn: true, createdAt: true, memberships: { include: { organization: { select: { id: true, name: true } } } } } },
        devices: { where: { archivedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, reference: true, manufacturerName: true, modelName: true, serialNumber: true, registrationStatus: true, operationalStatus: true, maintenanceStatus: true, nextMaintenanceAt: true } },
        inquiries: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, reference: true, type: true, status: true, subject: true, createdAt: true } },
      },
    });
    if (!c) throw notFound("Customer");
    await audit(req, "customer.view", "customer", id);
    res.json(c);
  }),
);

adminCustomersRouter.put(
  "/:id",
  requirePermission("customers.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({
      name: z.string().trim().min(1).max(160),
      phone: z.string().trim().max(40).regex(/^[+0-9 ()-]*$/),
      street: z.string().trim().max(160), postalCode: z.string().trim().max(12), city: z.string().trim().max(80),
      country: z.string().trim().length(2).or(z.literal("")),
      preferredLocale: z.enum(["nl", "en"]),
      notes: z.string().trim().max(4000),
    }), req);
    const before = await prisma.customer.findUnique({ where: { id } });
    if (!before) throw notFound("Customer");
    await prisma.customer.update({
      where: { id },
      data: { ...b, phone: b.phone || null, street: b.street || null, postalCode: b.postalCode || null, city: b.city || null, country: b.country ? b.country.toUpperCase() : null, notes: b.notes || null },
    });
    await audit(req, "customer.update", "customer", id);
    res.json({ ok: true });
  }),
);

/** Creates a customer (for phone orders) or returns the existing record with that e-mail. */
adminCustomersRouter.post(
  "/",
  requirePermission("customers.create"),
  ah(async (req, res) => {
    const b = parseBody(z.object({ name: z.string().trim().min(1).max(160), email: z.email().max(200), phone: z.string().trim().max(40).default(""), preferredLocale: z.enum(["nl", "en"]).default("nl") }), req);
    const existing = await prisma.customer.findUnique({ where: { email: b.email.toLowerCase() } });
    if (existing) throw conflict("A customer with this e-mail address already exists", { id: existing.id });
    const c = await prisma.customer.create({ data: { ...b, email: b.email.toLowerCase(), phone: b.phone || null } });
    await audit(req, "customer.create", "customer", c.id);
    res.status(201).json({ id: c.id });
  }),
);

/** Invites a CRM customer without an account to the portal. */
adminCustomersRouter.post(
  "/:id/portal-invite",
  requirePermission("customers.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const c = await prisma.customer.findUnique({ where: { id } });
    if (!c) throw notFound("Customer");
    if (c.userId) {
      const u = await prisma.user.findUniqueOrThrow({ where: { id: c.userId } });
      if (u.emailVerifiedAt) throw conflict("This customer already has an active portal account");
      const token = await issueToken(prisma, u.id, "ORG_INVITE");
      await queueEmail({ to: u.email, templateKey: "org.invite", locale: u.locale, relatedType: "customer", relatedId: id, vars: { inviterName: "Fermeditech", organizationName: "Fermeditech", actionUrl: portalLink(`/invite?token=${token}`) } });
    } else {
      if (await prisma.user.findUnique({ where: { email: c.email } })) throw conflict("This e-mail address already has an account");
      const [first, ...rest] = c.name.split(" ");
      const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
      const u = await prisma.user.create({
        data: { email: c.email, type: "CUSTOMER", firstName: first ?? c.name, lastName: rest.join(" "), phone: c.phone, locale: c.preferredLocale, passwordHash: await argon2.hash(randomToken()), roles: { create: { roleId: role.id } } },
      });
      await prisma.customer.update({ where: { id }, data: { userId: u.id } });
      const token = await issueToken(prisma, u.id, "ORG_INVITE");
      await queueEmail({ to: u.email, templateKey: "org.invite", locale: u.locale, relatedType: "customer", relatedId: id, vars: { inviterName: "Fermeditech", organizationName: "Fermeditech", actionUrl: portalLink(`/invite?token=${token}`) } });
    }
    await audit(req, "customer.portal_invite", "customer", id);
    res.json({ ok: true });
  }),
);

/* ───── Organizations ───── */

const ORG_TYPES = ["HOSPITAL", "CLINIC", "NURSING_HOME", "HOME_CARE", "PHARMACY", "OTHER"] as const;
const orgInput = z.object({
  name: z.string().trim().min(1).max(160),
  type: z.enum(ORG_TYPES),
  kvkNumber: z.string().trim().max(20).regex(/^\d*$/, "KvK numbers contain digits only").default(""),
  vatNumber: z.string().trim().max(20).default(""),
  email: z.union([z.literal(""), z.email()]).default(""),
  phone: z.string().trim().max(40).regex(/^[+0-9 ()-]*$/).default(""),
  isActive: z.boolean().default(true),
});
const orgData = (b: z.infer<typeof orgInput>) => ({ ...b, kvkNumber: b.kvkNumber || null, vatNumber: b.vatNumber || null, email: b.email || null, phone: b.phone || null });

adminOrganizationsRouter.get(
  "/",
  requirePermission("organizations.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination, req);
    const where = { deletedAt: null, ...(f.q ? { OR: [{ name: { contains: f.q, mode: "insensitive" as const } }, { kvkNumber: { contains: f.q } }, { email: { contains: f.q, mode: "insensitive" as const } }] } : {}) };
    const [total, rows] = await Promise.all([
      prisma.organization.count({ where }),
      prisma.organization.findMany({ where, orderBy: { name: "asc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, include: { _count: { select: { members: true, devices: { where: { archivedAt: null } }, locations: true } } } }),
    ]);
    res.json(paged(rows.map((o) => ({ id: o.id, name: o.name, type: o.type, kvkNumber: o.kvkNumber, isActive: o.isActive, members: o._count.members, devices: o._count.devices, locations: o._count.locations })), total, f.page, f.pageSize));
  }),
);

adminOrganizationsRouter.post(
  "/",
  requirePermission("organizations.create"),
  ah(async (req, res) => {
    const b = parseBody(orgInput, req);
    const o = await prisma.organization.create({ data: orgData(b) });
    await audit(req, "organization.create", "organization", o.id);
    res.status(201).json({ id: o.id });
  }),
);

adminOrganizationsRouter.get(
  "/:id",
  requirePermission("organizations.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const o = await prisma.organization.findFirst({
      where: { id, deletedAt: null },
      include: {
        locations: { orderBy: { name: "asc" } },
        departments: { orderBy: { name: "asc" } },
        members: { orderBy: { createdAt: "asc" }, include: { user: { select: { id: true, email: true, firstName: true, lastName: true, emailVerifiedAt: true, lastLoginAt: true, customer: { select: { id: true } } } } } },
        devices: { where: { archivedAt: null }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, reference: true, manufacturerName: true, modelName: true, serialNumber: true, registrationStatus: true, maintenanceStatus: true, nextMaintenanceAt: true, location: { select: { name: true } } } },
      },
    });
    if (!o) throw notFound("Organization");
    res.json({
      ...o,
      members: o.members.map((m) => ({ userId: m.user.id, customerId: m.user.customer?.id ?? null, email: m.user.email, firstName: m.user.firstName, lastName: m.user.lastName, role: m.role, status: m.user.emailVerifiedAt ? "ACTIVE" : "INVITED", lastLoginAt: m.user.lastLoginAt })),
    });
  }),
);

adminOrganizationsRouter.put(
  "/:id",
  requirePermission("organizations.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(orgInput, req);
    const r = await prisma.organization.updateMany({ where: { id, deletedAt: null }, data: orgData(b) });
    if (!r.count) throw notFound("Organization");
    await audit(req, "organization.update", "organization", id, b);
    res.json({ ok: true });
  }),
);

adminOrganizationsRouter.delete(
  "/:id",
  requirePermission("organizations.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    if (await prisma.device.count({ where: { organizationId: id, archivedAt: null } })) throw conflict("Transfer or archive this organization's devices first");
    const r = await prisma.organization.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date(), isActive: false } });
    if (!r.count) throw notFound("Organization");
    await prisma.organizationUser.deleteMany({ where: { organizationId: id } });
    await audit(req, "organization.delete", "organization", id);
    res.status(204).end();
  }),
);

const locationInput = z.object({
  name: z.string().trim().min(1).max(120), street: z.string().trim().min(1).max(160), postalCode: z.string().trim().min(1).max(12),
  city: z.string().trim().min(1).max(80), country: z.string().trim().length(2).default("NL"),
});

adminOrganizationsRouter.post(
  "/:id/locations",
  requirePermission("organizations.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(locationInput, req);
    const l = await prisma.organizationLocation.create({ data: { ...b, country: b.country.toUpperCase(), organizationId: id } });
    await audit(req, "organization.location_create", "organization", id, { locationId: l.id });
    res.status(201).json(l);
  }),
);

adminOrganizationsRouter.delete(
  "/:id/locations/:locationId",
  requirePermission("organizations.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const locationId = uuidParam(req, "locationId");
    if (await prisma.device.count({ where: { locationId, archivedAt: null } })) throw conflict("Move the devices at this location first");
    const r = await prisma.organizationLocation.deleteMany({ where: { id: locationId, organizationId: id } });
    if (!r.count) throw notFound("Location");
    await audit(req, "organization.location_delete", "organization", id, { locationId });
    res.status(204).end();
  }),
);

adminOrganizationsRouter.post(
  "/:id/departments",
  requirePermission("organizations.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({ name: z.string().trim().min(1).max(120), locationId: z.uuid().nullable().default(null) }), req);
    if (b.locationId && !(await prisma.organizationLocation.findFirst({ where: { id: b.locationId, organizationId: id } }))) throw badRequest("Unknown location");
    const d = await prisma.department.create({ data: { ...b, organizationId: id } });
    await audit(req, "organization.department_create", "organization", id, { departmentId: d.id });
    res.status(201).json(d);
  }),
);

adminOrganizationsRouter.delete(
  "/:id/departments/:departmentId",
  requirePermission("organizations.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const departmentId = uuidParam(req, "departmentId");
    if (await prisma.device.count({ where: { departmentId, archivedAt: null } })) throw conflict("Move the devices in this department first");
    const r = await prisma.department.deleteMany({ where: { id: departmentId, organizationId: id } });
    if (!r.count) throw notFound("Department");
    await audit(req, "organization.department_delete", "organization", id, { departmentId });
    res.status(204).end();
  }),
);

adminOrganizationsRouter.post(
  "/:id/members",
  requirePermission("organizations.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    if (!(await prisma.organization.findFirst({ where: { id, deletedAt: null } }))) throw notFound("Organization");
    const b = parseBody(z.object({
      email: z.email().max(200), firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80),
      role: z.enum(["ORG_ADMIN", "ORG_STAFF"]), locale: z.enum(["nl", "en"]).default("nl"),
    }), req);
    const r = await addOrganizationMember(id, b, "Fermeditech");
    await audit(req, "organization.member_add", "organization", id, { userId: r.userId, role: b.role });
    res.status(201).json(r);
  }),
);

adminOrganizationsRouter.put(
  "/:id/members/:userId",
  requirePermission("organizations.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const userId = uuidParam(req, "userId");
    const { role } = parseBody(z.object({ role: z.enum(["ORG_ADMIN", "ORG_STAFF"]) }), req);
    if (role === "ORG_STAFF") await assertNotLastAdmin(id, userId);
    const r = await prisma.organizationUser.updateMany({ where: { organizationId: id, userId }, data: { role } });
    if (!r.count) throw notFound("Member");
    await audit(req, "organization.member_role", "organization", id, { userId, role });
    res.json({ ok: true });
  }),
);

adminOrganizationsRouter.delete(
  "/:id/members/:userId",
  requirePermission("organizations.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const userId = uuidParam(req, "userId");
    const r = await prisma.organizationUser.deleteMany({ where: { organizationId: id, userId } });
    if (!r.count) throw notFound("Member");
    await audit(req, "organization.member_remove", "organization", id, { userId });
    res.status(204).end();
  }),
);
