// Manufacturer module API.
//  - /api/admin/assignments: staff assign and return units, read the full history, AI summaries and questions.
//  - /api/admin/manufacturers/:id/accounts and /notifications: manufacturer logins (invite only) and e-mail settings.
//  - /api/manufacturer: the manufacturer's own portal, always scoped to its own products; customers are shown
//    only by reference and city.
import { Router, type Request } from "express";
import argon2 from "argon2";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, AppError, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { queueEmail } from "../../core/mail.js";
import { randomToken } from "../../core/crypto.js";
import { issueToken, manufacturerLink } from "../portal/accounts.js";
import { aiEnabled } from "../ai/client.js";
import {
  addNote, aiAsk, aiSummary, assignUnit, changeExpectedReturn, describeEvent, returnUnit, riskFlags, unitHistory, RETURN_CONDITIONS,
} from "./service.js";

const aiLimiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many AI requests. Please wait a minute." } } });
const dateInput = z.iso.date().nullable().transform((v) => (v ? new Date(`${v}T12:00:00Z`) : null));
const question = z.string().trim().min(3).max(500);

const productName = (translations: { locale: string; name: string }[]) => translations.find((t) => t.locale === "en")?.name ?? translations[0]?.name ?? "";

/** Units with their open assignment and flags (shared by the admin overview and the manufacturer portal). */
async function unitsWithFlags(where: object, take = 500) {
  const units = await prisma.inventoryUnit.findMany({
    where, take, orderBy: { updatedAt: "desc" },
    include: {
      product: { include: { translations: true, manufacturer: { select: { id: true, name: true } } } },
      assignments: { orderBy: { assignedAt: "desc" }, take: 20, include: { customer: { select: { id: true, name: true, reference: true, city: true } } } },
      events: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  return units.map((u) => ({ u, flags: riskFlags({ condition: u.condition, lastEventAt: u.events[0]?.createdAt ?? u.createdAt }, u.assignments), open: u.assignments.find((a) => !a.returnedAt) ?? null }));
}

const recentEvents = async (where: object, take = 30) =>
  (await prisma.unitEvent.findMany({ where, orderBy: { createdAt: "desc" }, take, include: { unit: { select: { id: true, serialNumber: true, product: { select: { translations: true } } } } } }))
    .map((e) => ({ id: e.id, type: e.type, at: e.createdAt, ...describeEvent(e.type, e.data, "en"), unit: { id: e.unit.id, serialNumber: e.unit.serialNumber, product: productName(e.unit.product.translations) } }));

// ============================================================ admin

export const adminAssignmentsRouter = Router();

adminAssignmentsRouter.get(
  "/overview",
  requirePermission("inventory.view"),
  ah(async (_req, res) => {
    const now = new Date();
    const [open, overdue, returned30, rows, events, ai] = await Promise.all([
      prisma.unitAssignment.count({ where: { returnedAt: null } }),
      prisma.unitAssignment.count({ where: { returnedAt: null, expectedReturnAt: { lt: now } } }),
      prisma.unitAssignment.count({ where: { returnedAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } } }),
      unitsWithFlags({ assignments: { some: {} } }),
      recentEvents({}),
      aiEnabled(),
    ]);
    const flagged = rows.filter((r) => r.flags.length).sort((a, b) => b.flags.filter((f) => f.severity === "high").length - a.flags.filter((f) => f.severity === "high").length).slice(0, 12);
    res.json({
      counts: { open, overdue, returned30, flaggedUnits: rows.filter((r) => r.flags.length).length },
      flagged: flagged.map(({ u, flags }) => ({ id: u.id, serialNumber: u.serialNumber, product: productName(u.product.translations), manufacturer: u.product.manufacturer.name, condition: u.condition, flags })),
      events, aiEnabled: ai,
    });
  }),
);

adminAssignmentsRouter.get(
  "/",
  requirePermission("inventory.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ status: z.enum(["open", "overdue", "returned", "all"]).default("open"), productId: z.uuid().optional(), manufacturerId: z.uuid().optional() }), req);
    const now = new Date();
    const where = {
      ...(f.status === "open" ? { returnedAt: null } : f.status === "overdue" ? { returnedAt: null, expectedReturnAt: { lt: now } } : f.status === "returned" ? { returnedAt: { not: null } } : {}),
      ...(f.productId || f.manufacturerId ? { unit: { ...(f.productId ? { productId: f.productId } : {}), ...(f.manufacturerId ? { product: { manufacturerId: f.manufacturerId } } : {}) } } : {}),
      ...(f.q ? { OR: [
        { reference: { contains: f.q, mode: "insensitive" as const } },
        { unit: { serialNumber: { contains: f.q, mode: "insensitive" as const } } },
        { customer: { name: { contains: f.q, mode: "insensitive" as const } } },
        { customer: { reference: { contains: f.q, mode: "insensitive" as const } } },
      ] } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.unitAssignment.count({ where }),
      prisma.unitAssignment.findMany({
        where, orderBy: { assignedAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize,
        include: { customer: { select: { id: true, name: true, reference: true, city: true } }, unit: { include: { product: { include: { translations: true, manufacturer: true } } } } },
      }),
    ]);
    res.json(paged(rows.map((a) => ({
      id: a.id, reference: a.reference, assignedAt: a.assignedAt, expectedReturnAt: a.expectedReturnAt, returnedAt: a.returnedAt, returnCondition: a.returnCondition,
      overdue: !a.returnedAt && !!a.expectedReturnAt && a.expectedReturnAt < now,
      customer: { id: a.customer.id, name: a.customer.name, reference: a.customer.reference ?? "", city: a.customer.city ?? "" },
      unit: { id: a.unitId, serialNumber: a.unit.serialNumber, product: productName(a.unit.product.translations), manufacturer: a.unit.product.manufacturer.name },
    })), total, f.page, f.pageSize));
  }),
);

/** Customer picker for the assign dialog. */
adminAssignmentsRouter.get(
  "/customers",
  requirePermission("inventory.assign"),
  ah(async (req, res) => {
    const { q } = parseQuery(z.object({ q: z.string().trim().max(100).default("") }), req);
    const rows = await prisma.customer.findMany({
      where: { anonymizedAt: null, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { reference: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }] } : {}) },
      orderBy: { name: "asc" }, take: 20,
      include: { unitAssignments: { where: { returnedAt: null }, select: { id: true } } },
    });
    res.json({ items: rows.map((c) => ({ id: c.id, name: c.name, email: c.email, city: c.city ?? "", reference: c.reference ?? "", openAssignments: c.unitAssignments.length })) });
  }),
);

adminAssignmentsRouter.get(
  "/units/:id",
  requirePermission("inventory.view"),
  ah(async (req, res) => {
    const h = await unitHistory(uuidParam(req), "staff");
    res.json({ ...h, aiEnabled: await aiEnabled() });
  }),
);

adminAssignmentsRouter.post(
  "/units/:id/assign",
  requirePermission("inventory.assign"),
  ah(async (req, res) => {
    const unitId = uuidParam(req);
    const input = parseBody(z.object({ customerId: z.uuid(), expectedReturnAt: dateInput.default(null), notes: z.string().trim().max(1000).default("") }), req);
    if (input.expectedReturnAt && input.expectedReturnAt < new Date(Date.now() - 86_400_000)) throw new AppError(400, "BAD_DATE", "The expected return date is in the past.");
    const out = await assignUnit({ unitId, ...input }, req.auth!.user.id);
    await audit(req, "unit.assign", "inventory_unit", unitId, { assignment: out.reference, customerId: input.customerId });
    res.status(201).json(out);
  }),
);

adminAssignmentsRouter.post(
  "/units/:id/return",
  requirePermission("inventory.assign"),
  ah(async (req, res) => {
    const unitId = uuidParam(req);
    const input = parseBody(z.object({ condition: z.enum(RETURN_CONDITIONS), notes: z.string().trim().max(1000).default(""), returnedAt: z.iso.date().optional() }), req);
    const out = await returnUnit(unitId, { condition: input.condition, notes: input.notes, returnedAt: input.returnedAt ? new Date(`${input.returnedAt}T12:00:00Z`) : undefined }, req.auth!.user.id);
    await audit(req, "unit.return", "inventory_unit", unitId, { assignment: out.reference, condition: input.condition });
    res.json(out);
  }),
);

adminAssignmentsRouter.put(
  "/units/:id/expected-return",
  requirePermission("inventory.assign"),
  ah(async (req, res) => {
    const unitId = uuidParam(req);
    const { expectedReturnAt } = parseBody(z.object({ expectedReturnAt: dateInput }), req);
    await changeExpectedReturn(unitId, expectedReturnAt, req.auth!.user.id);
    await audit(req, "unit.expected_return", "inventory_unit", unitId, { expectedReturnAt });
    res.json({ ok: true });
  }),
);

/** A note that is shared with the manufacturer (e-mailed and shown in their portal). */
adminAssignmentsRouter.post(
  "/units/:id/notes",
  requirePermission("inventory.edit"),
  ah(async (req, res) => {
    const unitId = uuidParam(req);
    const { text } = parseBody(z.object({ text: z.string().trim().min(2).max(1000) }), req);
    if (!(await prisma.inventoryUnit.findUnique({ where: { id: unitId } }))) throw notFound("Unit");
    await addNote(unitId, text, req.auth!.user.id);
    await audit(req, "unit.note", "inventory_unit", unitId);
    res.status(201).json({ ok: true });
  }),
);

/** Complete history of one product: every unit, its status, assignments and warning signs. */
adminAssignmentsRouter.get(
  "/products/:id",
  requirePermission("inventory.view"),
  ah(async (req, res) => {
    const productId = uuidParam(req);
    const product = await prisma.product.findUnique({ where: { id: productId }, include: { translations: true, manufacturer: true } });
    if (!product) throw notFound("Product");
    const [rows, events, ai] = await Promise.all([unitsWithFlags({ productId }), recentEvents({ productId }, 100), aiEnabled()]);
    res.json({
      product: { id: product.id, name: productName(product.translations), modelNumber: product.modelNumber ?? "", sku: product.sku ?? "", manufacturer: { id: product.manufacturerId, name: product.manufacturer.name } },
      units: rows.map(({ u, flags, open }) => ({
        id: u.id, serialNumber: u.serialNumber, condition: u.condition, assignments: u.assignments.length, flags,
        current: open ? { reference: open.reference, customer: { id: open.customer.id, name: open.customer.name, reference: open.customer.reference ?? "", city: open.customer.city ?? "" }, assignedAt: open.assignedAt, expectedReturnAt: open.expectedReturnAt } : null,
      })),
      events, aiEnabled: ai,
    });
  }),
);

const insightScope = z.object({ unitId: z.uuid().optional(), productId: z.uuid().optional(), manufacturerId: z.uuid().optional() })
  .refine((s) => [s.unitId, s.productId, s.manufacturerId].filter(Boolean).length === 1, "Choose one unit, product or manufacturer");

adminAssignmentsRouter.post(
  "/insights",
  requirePermission("inventory.view"),
  aiLimiter,
  ah(async (req, res) => {
    res.json(await aiSummary(parseBody(insightScope, req)));
  }),
);

adminAssignmentsRouter.post(
  "/ask",
  requirePermission("inventory.view"),
  aiLimiter,
  ah(async (req, res) => {
    const input = parseBody(z.object({ question, productId: z.uuid().optional(), manufacturerId: z.uuid().optional() }), req);
    res.json(await aiAsk(input.question, input));
  }),
);

// ============================================================ admin: manufacturer accounts and notifications

export const adminManufacturerAccountsRouter = Router({ mergeParams: true });

async function manufacturerOr404(req: Request) {
  const m = await prisma.manufacturer.findUnique({ where: { id: uuidParam(req) } });
  if (!m) throw notFound("Manufacturer");
  return m;
}

adminManufacturerAccountsRouter.get(
  "/:id/accounts",
  requirePermission("manufacturers.view"),
  ah(async (req, res) => {
    const m = await manufacturerOr404(req);
    const users = await prisma.user.findMany({ where: { manufacturerId: m.id, deletedAt: null }, orderBy: { createdAt: "asc" } });
    res.json({
      manufacturer: { id: m.id, name: m.name, notificationEmail: m.notificationEmail ?? "", notifyLocale: m.notifyLocale, weeklyDigest: m.weeklyDigest, lastDigestAt: m.lastDigestAt },
      items: users.map((u) => ({ id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, isActive: u.isActive, activated: !!u.emailVerifiedAt, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt })),
    });
  }),
);

async function sendAccountInvite(userId: string, manufacturerName: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const token = await issueToken(prisma, user.id, "ACCOUNT_INVITE");
  await queueEmail({
    to: user.email, templateKey: "auth.account_invite", locale: user.locale, relatedType: "user", relatedId: user.id,
    vars: { firstName: user.firstName, organization: manufacturerName, actionUrl: manufacturerLink(`/accept-invite?token=${token}`) },
  });
}

adminManufacturerAccountsRouter.post(
  "/:id/accounts",
  requirePermission("manufacturers.manage"),
  ah(async (req, res) => {
    const m = await manufacturerOr404(req);
    const input = parseBody(z.object({
      email: z.email().max(200).transform((e) => e.toLowerCase()), firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().max(80).default(""),
      locale: z.enum(["nl", "en"]).default("en"),
    }), req);
    if (await prisma.user.findUnique({ where: { email: input.email } })) throw new AppError(409, "EMAIL_IN_USE", "There is already an account with this e-mail address.");
    const user = await prisma.user.create({
      data: { email: input.email, firstName: input.firstName, lastName: input.lastName, locale: input.locale, type: "MANUFACTURER", manufacturerId: m.id, passwordHash: await argon2.hash(randomToken()) },
    });
    await sendAccountInvite(user.id, m.name);
    await audit(req, "manufacturer_account.invite", "user", user.id, { manufacturerId: m.id, email: input.email });
    res.status(201).json({ id: user.id });
  }),
);

adminManufacturerAccountsRouter.post(
  "/:id/accounts/:userId/resend",
  requirePermission("manufacturers.manage"),
  ah(async (req, res) => {
    const m = await manufacturerOr404(req);
    const userId = uuidParam(req, "userId");
    const user = await prisma.user.findFirst({ where: { id: userId, manufacturerId: m.id, deletedAt: null } });
    if (!user) throw notFound("Account");
    if (user.emailVerifiedAt) throw new AppError(409, "ALREADY_ACTIVE", "This account is already active. The user can use 'Forgot password' to reset.");
    await sendAccountInvite(user.id, m.name);
    await audit(req, "manufacturer_account.resend", "user", user.id);
    res.json({ ok: true });
  }),
);

adminManufacturerAccountsRouter.put(
  "/:id/accounts/:userId",
  requirePermission("manufacturers.manage"),
  ah(async (req, res) => {
    const m = await manufacturerOr404(req);
    const userId = uuidParam(req, "userId");
    const { isActive } = parseBody(z.object({ isActive: z.boolean() }), req);
    const user = await prisma.user.findFirst({ where: { id: userId, manufacturerId: m.id, deletedAt: null } });
    if (!user) throw notFound("Account");
    await prisma.user.update({ where: { id: user.id }, data: { isActive } });
    if (!isActive) await prisma.session.deleteMany({ where: { userId: user.id } });
    await audit(req, isActive ? "manufacturer_account.activate" : "manufacturer_account.deactivate", "user", user.id);
    res.json({ ok: true });
  }),
);

const notificationInput = z.object({
  notificationEmail: z.union([z.email().max(200), z.literal("")]).default(""),
  notifyLocale: z.enum(["nl", "en"]),
  weeklyDigest: z.boolean(),
});

adminManufacturerAccountsRouter.put(
  "/:id/notifications",
  requirePermission("manufacturers.edit"),
  ah(async (req, res) => {
    const m = await manufacturerOr404(req);
    const input = parseBody(notificationInput, req);
    await prisma.manufacturer.update({ where: { id: m.id }, data: { ...input, notificationEmail: input.notificationEmail.toLowerCase() || null } });
    await audit(req, "manufacturer.notifications", "manufacturer", m.id, input);
    res.json({ ok: true });
  }),
);

// ============================================================ manufacturer portal

export const manufacturerPortalRouter = Router();
const mid = (req: Request) => req.auth!.manufacturerId!;

manufacturerPortalRouter.get(
  "/overview",
  ah(async (req, res) => {
    const m = await prisma.manufacturer.findUniqueOrThrow({ where: { id: mid(req) } });
    const scope = { product: { manufacturerId: m.id } };
    const [rows, events, ai, products] = await Promise.all([
      unitsWithFlags(scope), recentEvents({ manufacturerId: m.id }, 20), aiEnabled(),
      prisma.product.count({ where: { manufacturerId: m.id, deletedAt: null } }),
    ]);
    const byCondition: Record<string, number> = {};
    for (const { u } of rows) byCondition[u.condition] = (byCondition[u.condition] ?? 0) + 1;
    res.json({
      manufacturer: { name: m.name, notifyLocale: m.notifyLocale, weeklyDigest: m.weeklyDigest },
      counts: {
        products, units: rows.length, withCustomers: rows.filter((r) => r.open).length,
        overdue: rows.filter((r) => r.open?.expectedReturnAt && r.open.expectedReturnAt < new Date()).length,
        flagged: rows.filter((r) => r.flags.length).length,
      },
      byCondition,
      flagged: rows.filter((r) => r.flags.length).slice(0, 10).map(({ u, flags }) => ({ id: u.id, serialNumber: u.serialNumber, product: productName(u.product.translations), condition: u.condition, flags })),
      events, aiEnabled: ai,
    });
  }),
);

manufacturerPortalRouter.get(
  "/products",
  ah(async (req, res) => {
    const products = await prisma.product.findMany({
      where: { manufacturerId: mid(req), deletedAt: null },
      include: { translations: true, inventoryUnits: { select: { condition: true } } },
      orderBy: { createdAt: "asc" },
    });
    res.json({
      items: products.map((p) => {
        const byCondition: Record<string, number> = {};
        for (const u of p.inventoryUnits) byCondition[u.condition] = (byCondition[u.condition] ?? 0) + 1;
        return { id: p.id, name: productName(p.translations), modelNumber: p.modelNumber ?? "", sku: p.sku ?? "", units: p.inventoryUnits.length, byCondition };
      }),
    });
  }),
);

manufacturerPortalRouter.get(
  "/units",
  ah(async (req, res) => {
    const f = parseQuery(z.object({ productId: z.uuid().optional(), q: z.string().trim().max(80).optional() }), req);
    const rows = await unitsWithFlags({
      product: { manufacturerId: mid(req) }, ...(f.productId ? { productId: f.productId } : {}),
      ...(f.q ? { serialNumber: { contains: f.q, mode: "insensitive" } } : {}),
    });
    res.json({
      items: rows.map(({ u, flags, open }) => ({
        id: u.id, serialNumber: u.serialNumber, condition: u.condition, product: { id: u.productId, name: productName(u.product.translations) }, assignments: u.assignments.length, flags,
        current: open ? { reference: open.reference, customer: { reference: open.customer.reference ?? "", city: open.customer.city ?? "" }, assignedAt: open.assignedAt, expectedReturnAt: open.expectedReturnAt } : null,
      })),
    });
  }),
);

manufacturerPortalRouter.get(
  "/units/:id",
  ah(async (req, res) => {
    const h = await unitHistory(uuidParam(req), "manufacturer", mid(req));
    res.json({ ...h, aiEnabled: await aiEnabled() });
  }),
);

/** Verifies that a unit or product belongs to the signed-in manufacturer. */
async function assertOwn(req: Request, scope: { unitId?: string; productId?: string }) {
  if (scope.unitId && !(await prisma.inventoryUnit.findFirst({ where: { id: scope.unitId, product: { manufacturerId: mid(req) } } }))) throw notFound("Unit");
  if (scope.productId && !(await prisma.product.findFirst({ where: { id: scope.productId, manufacturerId: mid(req) } }))) throw notFound("Product");
}

manufacturerPortalRouter.post(
  "/insights",
  aiLimiter,
  ah(async (req, res) => {
    const scope = parseBody(z.object({ unitId: z.uuid().optional(), productId: z.uuid().optional() }), req);
    await assertOwn(req, scope);
    res.json(await aiSummary(scope.unitId ? { unitId: scope.unitId } : scope.productId ? { productId: scope.productId } : { manufacturerId: mid(req) }));
  }),
);

manufacturerPortalRouter.post(
  "/ask",
  aiLimiter,
  ah(async (req, res) => {
    const input = parseBody(z.object({ question, productId: z.uuid().optional() }), req);
    await assertOwn(req, input);
    res.json(await aiAsk(input.question, input.productId ? { productId: input.productId } : { manufacturerId: mid(req) }));
  }),
);

manufacturerPortalRouter.put(
  "/settings",
  ah(async (req, res) => {
    const input = parseBody(z.object({ notifyLocale: z.enum(["nl", "en"]), weeklyDigest: z.boolean() }), req);
    await prisma.manufacturer.update({ where: { id: mid(req) }, data: input });
    await audit(req, "manufacturer.settings", "manufacturer", mid(req), input);
    res.json({ ok: true });
  }),
);
