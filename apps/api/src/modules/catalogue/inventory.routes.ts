// Physical units (serial-number tracking) and warehouses (spec §9). Never exposed publicly.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { recomputeAvailability } from "./service.js";
import { notifyEventsSoon, recordEvent } from "../units/service.js";

export const adminInventoryRouter = Router();

/** Conditions staff can set by hand. ASSIGNED is only set through an assignment (and cleared by its return). */
const CONDITIONS = ["AVAILABLE", "RESERVED", "RENTED", "IN_MAINTENANCE", "DAMAGED", "RETIRED"] as const;
const ALL_CONDITIONS = [...CONDITIONS, "ASSIGNED"] as const;
const MOVEMENT_FOR: Record<string, string> = {
  AVAILABLE: "RELEASE", RESERVED: "RESERVATION", RENTED: "RENTAL_OUT", IN_MAINTENANCE: "MAINTENANCE_IN", DAMAGED: "ADJUSTMENT", RETIRED: "WRITE_OFF",
};

adminInventoryRouter.get(
  "/warehouses",
  requirePermission("inventory.view"),
  ah(async (_req, res) => {
    const rows = await prisma.warehouse.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { units: true } } } });
    res.json({ items: rows.map((w) => ({ id: w.id, name: w.name, address: w.address ?? "", isActive: w.isActive, units: w._count.units })) });
  }),
);

const warehouseInput = z.object({ name: z.string().trim().min(1).max(120), address: z.string().trim().max(300).default(""), isActive: z.boolean().default(true) });

adminInventoryRouter.post(
  "/warehouses",
  requirePermission("inventory.create"),
  ah(async (req, res) => {
    const input = parseBody(warehouseInput, req);
    const w = await prisma.warehouse.create({ data: { ...input, address: input.address || null } });
    await audit(req, "warehouse.create", "warehouse", w.id, input);
    res.status(201).json({ id: w.id });
  }),
);

adminInventoryRouter.put(
  "/warehouses/:id",
  requirePermission("inventory.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const input = parseBody(warehouseInput, req);
    await prisma.warehouse.update({ where: { id }, data: { ...input, address: input.address || null } });
    await audit(req, "warehouse.update", "warehouse", id, input);
    res.json({ ok: true });
  }),
);

adminInventoryRouter.get(
  "/units",
  requirePermission("inventory.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ productId: z.uuid().optional(), condition: z.enum(ALL_CONDITIONS).optional(), warehouseId: z.uuid().optional() }), req);
    const where = {
      ...(f.productId ? { productId: f.productId } : {}),
      ...(f.condition ? { condition: f.condition } : {}),
      ...(f.warehouseId ? { warehouseId: f.warehouseId } : {}),
      ...(f.q ? { serialNumber: { contains: f.q, mode: "insensitive" as const } } : {}),
    };
    const [total, rows, summary] = await Promise.all([
      prisma.inventoryUnit.count({ where }),
      prisma.inventoryUnit.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (f.page - 1) * f.pageSize,
        take: f.pageSize,
        include: { warehouse: true, product: { include: { manufacturer: true, translations: { where: { locale: "nl" } } } } },
      }),
      prisma.inventoryUnit.groupBy({ by: ["condition"], _count: true, where: f.productId ? { productId: f.productId } : {} }),
    ]);
    res.json({
      ...paged(rows.map((u) => ({
        id: u.id, serialNumber: u.serialNumber, condition: u.condition, purpose: u.purpose, notes: u.notes ?? "",
        warehouse: u.warehouse ? { id: u.warehouse.id, name: u.warehouse.name } : null,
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
      productId: z.uuid(), warehouseId: z.uuid().nullable().default(null),
      serialNumber: z.string().trim().min(1).max(80), purpose: z.enum(["RENTAL", "SALE", "LOAN", "SPARE"]), notes: z.string().trim().max(500).default(""),
    }), req);
    if (!(await prisma.product.findFirst({ where: { id: input.productId, deletedAt: null } }))) throw badRequest("Unknown product");
    const unit = await prisma.$transaction(async (tx) => {
      const u = await tx.inventoryUnit.create({ data: { ...input, notes: input.notes || null } });
      await tx.stockMovement.create({ data: { unitId: u.id, type: "RECEIPT", toWarehouseId: input.warehouseId, actorId: req.auth!.user.id } });
      const wh = input.warehouseId ? await tx.warehouse.findUnique({ where: { id: input.warehouseId } }) : null;
      await recordEvent(tx, { unitId: u.id, type: "RECEIVED", actorId: req.auth!.user.id, data: { warehouse: wh?.name ?? null, purpose: input.purpose } });
      await recomputeAvailability(input.productId, tx);
      return u;
    });
    notifyEventsSoon();
    await audit(req, "inventory_unit.create", "inventory_unit", unit.id, input);
    res.status(201).json({ id: unit.id });
  }),
);

/** Condition/location changes always write a stock movement in the same transaction. */
adminInventoryRouter.put(
  "/units/:id",
  requirePermission("inventory.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const input = parseBody(z.object({ condition: z.enum(ALL_CONDITIONS), warehouseId: z.uuid().nullable(), notes: z.string().trim().max(500).default(""), reference: z.string().trim().max(60).default("") }), req);
    const cur = await prisma.inventoryUnit.findUnique({ where: { id } });
    if (!cur) throw notFound("Unit");
    if (cur.condition === "RETIRED" && input.condition !== "RETIRED") throw badRequest("Retired units cannot be reactivated");
    if (cur.condition === "ASSIGNED" && input.condition !== "ASSIGNED") throw badRequest("This unit is with a customer. Register the return first (Assignments).");
    if (cur.condition !== "ASSIGNED" && input.condition === "ASSIGNED") throw badRequest("Use Assign to customer to hand a unit to a customer.");
    await prisma.$transaction(async (tx) => {
      await tx.inventoryUnit.update({ where: { id }, data: { condition: input.condition, warehouseId: input.warehouseId, notes: input.notes || null } });
      if (cur.condition !== input.condition) {
        await tx.stockMovement.create({ data: { unitId: id, type: MOVEMENT_FOR[input.condition] as never, reference: input.reference || null, actorId: req.auth!.user.id } });
        await recordEvent(tx, { unitId: id, type: "CONDITION_CHANGED", actorId: req.auth!.user.id, data: { from: cur.condition, to: input.condition, context: input.reference || null } });
      }
      if (cur.warehouseId !== input.warehouseId) {
        await tx.stockMovement.create({ data: { unitId: id, type: "TRANSFER", fromWarehouseId: cur.warehouseId, toWarehouseId: input.warehouseId, reference: input.reference || null, actorId: req.auth!.user.id } });
        const names = await tx.warehouse.findMany({ where: { id: { in: [cur.warehouseId, input.warehouseId].filter((x): x is string => !!x) } } });
        const n = (wid: string | null) => names.find((w) => w.id === wid)?.name ?? null;
        await recordEvent(tx, { unitId: id, type: "MOVED", actorId: req.auth!.user.id, data: { from: n(cur.warehouseId), to: n(input.warehouseId) } });
      }
      await recomputeAvailability(cur.productId, tx);
    });
    notifyEventsSoon();
    await audit(req, "inventory_unit.update", "inventory_unit", id, { before: { condition: cur.condition, warehouseId: cur.warehouseId }, after: input });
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
