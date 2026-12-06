// Units of a product (/api/admin/assignments): admins assign and return units, read the full history of a
// product or a unit, AI summaries and questions. Managed in Admin → Products → Units, assignments & history.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, AppError, notFound } from "../../core/errors.js";
import { parseBody, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { aiEnabled } from "../ai/client.js";
import {
  addNote, aiAsk, aiSummary, assignUnit, changeExpectedReturn, describeEvent, returnUnit, riskFlags, unitHistory, RETURN_CONDITIONS,
} from "./service.js";

const aiLimiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many AI requests. Please wait a minute." } } });
const dateInput = z.iso.date().nullable().transform((v) => (v ? new Date(`${v}T12:00:00Z`) : null));
const question = z.string().trim().min(3).max(500);

const productName = (translations: { locale: string; name: string }[]) => translations.find((t) => t.locale === "en")?.name ?? translations[0]?.name ?? "";

/** Units with their open assignment and flags. */
async function unitsWithFlags(where: object, take = 500) {
  const units = await prisma.inventoryUnit.findMany({
    where, take, orderBy: { updatedAt: "desc" },
    include: {
      product: { include: { translations: true, manufacturer: { select: { id: true, name: true } } } },
      assignments: { orderBy: { assignedAt: "desc" }, take: 20 },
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
  "/units/:id",
  requirePermission("inventory.view"),
  ah(async (req, res) => {
    const h = await unitHistory(uuidParam(req));
    res.json({ ...h, aiEnabled: await aiEnabled() });
  }),
);

adminAssignmentsRouter.post(
  "/units/:id/assign",
  requirePermission("inventory.assign"),
  ah(async (req, res) => {
    const unitId = uuidParam(req);
    const input = parseBody(z.object({
      contact: z.object({
        name: z.string().trim().min(1, "Enter who receives the unit").max(160),
        email: z.union([z.literal(""), z.email("Enter a valid e-mail address").max(200)]).default(""),
        phone: z.string().trim().max(40).default(""),
        street: z.string().trim().max(160).default(""), postalCode: z.string().trim().max(12).default(""), city: z.string().trim().max(80).default(""),
      }),
      // Both dates are optional: no start date = today, no return date = open-ended.
      startDate: dateInput.default(null), expectedReturnAt: dateInput.default(null), notes: z.string().trim().max(1000).default("") }), req);
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const today = day(new Date());
    const start = input.startDate && day(input.startDate) !== today ? input.startDate : new Date();
    if (input.expectedReturnAt && day(input.expectedReturnAt) < day(start)) {
      throw new AppError(400, "BAD_DATE", "The return date is before the start date.", [{ path: "expectedReturnAt", message: "The return date is before the start date." }]);
    }
    const out = await assignUnit({ unitId, contact: input.contact, assignedAt: start, expectedReturnAt: input.expectedReturnAt, notes: input.notes }, req.auth!.user.id);
    await audit(req, "unit.assign", "inventory_unit", unitId, { assignment: out.reference });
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

/** An internal note on the unit's timeline. */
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
        id: u.id, serialNumber: u.serialNumber, condition: u.condition, purpose: u.purpose, notes: u.notes ?? "",
        assignments: u.assignments.length, flags,
        current: open ? {
          reference: open.reference, assignedAt: open.assignedAt, expectedReturnAt: open.expectedReturnAt,
          overdue: !!open.expectedReturnAt && open.expectedReturnAt < new Date(),
          contact: { name: open.contactName, street: open.contactStreet ?? "", postalCode: open.contactPostalCode ?? "", city: open.contactCity ?? "" },
        } : null,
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
