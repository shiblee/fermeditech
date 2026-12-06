// Physical units (serial-number tracking, spec §9). Never exposed publicly.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { recordEvent } from "../units/service.js";

export const adminInventoryRouter = Router();

/** Conditions an admin can set by hand. ASSIGNED is only set through an assignment (and cleared by its return). */
const CONDITIONS = ["AVAILABLE", "IN_MAINTENANCE", "DAMAGED", "RETIRED"] as const;
const ALL_CONDITIONS = [...CONDITIONS, "ASSIGNED"] as const;
const MOVEMENT_FOR: Record<string, string> = {
  AVAILABLE: "RELEASE", IN_MAINTENANCE: "MAINTENANCE_IN", DAMAGED: "ADJUSTMENT", RETIRED: "WRITE_OFF",
};

adminInventoryRouter.get(
  "/units",
  requirePermission("inventory.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ productId: z.uuid().optional(), condition: z.enum(ALL_CONDITIONS).optional() }), req);
    const where = {
      ...(f.productId ? { productId: f.productId } : {}),
      ...(f.condition ? { condition: f.condition } : {}),
      ...(f.q ? { serialNumber: { contains: f.q, mode: "insensitive" as const } } : {}),
    };
    const [total, rows, summary] = await Promise.all([
      prisma.inventoryUnit.count({ where }),
      prisma.inventoryUnit.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (f.page - 1) * f.pageSize,
        take: f.pageSize,
        include: { product: { include: { manufacturer: true, translations: { where: { locale: "nl" } } } } },
      }),
      prisma.inventoryUnit.groupBy({ by: ["condition"], _count: true, where: f.productId ? { productId: f.productId } : {} }),
    ]);
    res.json({
      ...paged(rows.map((u) => ({
        id: u.id, serialNumber: u.serialNumber, condition: u.condition, purpose: u.purpose, notes: u.notes ?? "",
        product: { id: u.productId, name: u.product.translations[0]?.name ?? "", manufacturer: u.product.manufacturer.name },
        updatedAt: u.updatedAt,
      })), total, f.page, f.pageSize),
      summary: Object.fromEntries(summary.map((s) => [s.condition, s._count])),
    });
  }),
);

adminInventoryRouter.post(
  "/units",
  requirePermission("inventory.create"),
  ah(async (req, res) => {
    const input = parseBody(z.object({
      // A new unit needs only its serial number (and optional notes); the purpose defaults to loan / replacement.
      productId: z.uuid(),
      serialNumber: z.string().trim().min(1).max(80), purpose: z.enum(["SALE", "LOAN", "SPARE"]).default("LOAN"), notes: z.string().trim().max(500).default(""),
    }), req);
    if (!(await prisma.product.findFirst({ where: { id: input.productId } }))) throw badRequest("Unknown product");
    const unit = await prisma.$transaction(async (tx) => {
      const u = await tx.inventoryUnit.create({ data: { ...input, notes: input.notes || null } });
      await tx.stockMovement.create({ data: { unitId: u.id, type: "RECEIPT", actorId: req.auth!.user.id } });
      await recordEvent(tx, { unitId: u.id, type: "RECEIVED", actorId: req.auth!.user.id, data: { purpose: input.purpose } });
      return u;
    });
    await audit(req, "inventory_unit.create", "inventory_unit", unit.id, input);
    res.status(201).json({ id: unit.id });
  }),
);

/** Condition changes always write a stock movement in the same transaction. */
adminInventoryRouter.put(
  "/units/:id",
  requirePermission("inventory.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const input = parseBody(z.object({ condition: z.enum(ALL_CONDITIONS), notes: z.string().trim().max(500).default(""), reference: z.string().trim().max(60).default("") }), req);
    const cur = await prisma.inventoryUnit.findUnique({ where: { id } });
    if (!cur) throw notFound("Unit");
    if (cur.condition === "RETIRED" && input.condition !== "RETIRED") throw badRequest("Retired units cannot be reactivated");
    if (cur.condition === "ASSIGNED" && input.condition !== "ASSIGNED") throw badRequest("This unit is with a customer. Register the return first (Assignments).");
    if (cur.condition !== "ASSIGNED" && input.condition === "ASSIGNED") throw badRequest("Use Assign to customer to hand a unit to a customer.");
    await prisma.$transaction(async (tx) => {
      await tx.inventoryUnit.update({ where: { id }, data: { condition: input.condition, notes: input.notes || null } });
      if (cur.condition !== input.condition) {
        await tx.stockMovement.create({ data: { unitId: id, type: MOVEMENT_FOR[input.condition] as never, reference: input.reference || null, actorId: req.auth!.user.id } });
        await recordEvent(tx, { unitId: id, type: "CONDITION_CHANGED", actorId: req.auth!.user.id, data: { from: cur.condition, to: input.condition, context: input.reference || null } });
      }
    });
    await audit(req, "inventory_unit.update", "inventory_unit", id, { before: { condition: cur.condition }, after: input });
    res.json({ ok: true });
  }),
);

adminInventoryRouter.get(
  "/units/:id/movements",
  requirePermission("inventory.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const rows = await prisma.stockMovement.findMany({ where: { unitId: id }, orderBy: { createdAt: "desc" }, take: 100 });
    res.json({ items: rows });
  }),
);
