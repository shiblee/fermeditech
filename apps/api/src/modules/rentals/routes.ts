// Rentals (spec §12): public/portal requests, admin booking workflow with unit allocation,
// overlap-proof reservations (database exclusion constraint), hand-over, return and inspection.
import { Router, type Request } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { canTransition, WORKFLOWS } from "@fermeditech/shared";
import { prisma, type Tx } from "../../core/db.js";
import { ah, AppError, badRequest, conflict, isReservationOverlap, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, can, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { nextReference } from "../../core/reference.js";
import { notifyEventsSoon, recordEvent } from "../units/service.js";
import { recomputeAvailability } from "../catalogue/service.js";
import { enabledLocales } from "../languages/service.js";
import { getSettingsMap } from "../settings/service.js";
import { portalScope } from "../devices/service.js";
import { availableCount, freeUnits, isoDay, lastDay, notifyRental, toRange } from "./service.js";

export const publicRentalsRouter = Router();
export const portalRentalsRouter = Router();
export const adminRentalsRouter = Router();

const MIN_FILL_MS = 3000;
const MAX_DAYS = 366;
const date = z.iso.date();
const limiter = rateLimit({ windowMs: 10 * 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please call us instead." } } });

function validPeriod(from: string, to: string) {
  const today = new Date().toISOString().slice(0, 10);
  if (from < today) throw new z.ZodError([{ code: "custom", path: ["startsAt"], message: "Choose a start date from today", input: from }]);
  if (to < from) throw new z.ZodError([{ code: "custom", path: ["endsAt"], message: "The end date must be on or after the start date", input: to }]);
  const r = toRange(from, to);
  if ((r.endsAt.getTime() - r.startsAt.getTime()) / 86_400_000 > MAX_DAYS) throw new z.ZodError([{ code: "custom", path: ["endsAt"], message: "Rentals longer than a year are arranged by contract; please contact us", input: to }]);
  return r;
}

async function rentableProduct(productId: string) {
  const p = await prisma.product.findFirst({ where: { id: productId, deletedAt: null, rentalEnabled: true }, include: { translations: { where: { status: "PUBLISHED" }, select: { name: true } } } });
  if (!p || !p.translations.length) throw badRequest("This product cannot be rented online");
  return p;
}

async function rentalsEnabled() {
  if (!(await getSettingsMap(["features"])).features?.rentalInquiries) throw new AppError(403, "FEATURE_DISABLED", "Online rental requests are not available. Please call us.");
}

async function createBooking(tx: Tx, b: { customerId: string; productIds: string[]; startsAt: Date; endsAt: Date; deliveryMethod: string; deliveryAddress: Record<string, string> | null; customerNotes: string | null; locale: string; source: string; actorId: string | null }) {
  const reference = await nextReference(tx, "RNT");
  const booking = await tx.rentalBooking.create({
    data: {
      reference, customerId: b.customerId, status: "REQUESTED", startsAt: b.startsAt, endsAt: b.endsAt, deliveryMethod: b.deliveryMethod,
      deliveryAddress: b.deliveryAddress ?? undefined, customerNotes: b.customerNotes, locale: b.locale, source: b.source,
      items: { create: b.productIds.map((productId) => ({ productId })) },
    },
  });
  await tx.rentalStatusHistory.create({ data: { bookingId: booking.id, toStatus: "REQUESTED", note: `Requested via ${b.source}`, isInternal: false, actorId: b.actorId } });
  return booking;
}

/* ───── Public ───── */

publicRentalsRouter.get(
  "/availability",
  rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false }),
  ah(async (req, res) => {
    const q = parseQuery(z.object({ productId: z.uuid(), from: date, to: date }), req);
    await rentableProduct(q.productId);
    const r = validPeriod(q.from, q.to);
    // Only a yes/no answer: stock levels are not public.
    res.json({ available: (await availableCount(q.productId, r.startsAt, r.endsAt)) > 0 });
  }),
);

/** Published products that can be rented (for the portal request form). */
publicRentalsRouter.get(
  "/products",
  ah(async (req, res) => {
    const locale = req.query.locale === "en" ? "en" : "nl";
    const rows = await prisma.product.findMany({
      where: { deletedAt: null, rentalEnabled: true, translations: { some: { status: "PUBLISHED" } } },
      select: { id: true, manufacturer: { select: { name: true } }, translations: { where: { status: "PUBLISHED" }, select: { locale: true, name: true } } },
    });
    res.json({ items: rows.map((p) => ({ id: p.id, manufacturer: p.manufacturer.name, name: (p.translations.find((t) => t.locale === locale) ?? p.translations[0])!.name })).sort((a, b) => a.name.localeCompare(b.name)) });
  }),
);

const requestSchema = z.object({
  productId: z.uuid(),
  startsAt: date,
  endsAt: date,
  deliveryMethod: z.enum(["DELIVERY", "PICKUP"]).default("DELIVERY"),
  firstName: z.string().trim().min(1, "Enter your first name").max(80),
  lastName: z.string().trim().min(1, "Enter your last name").max(80),
  email: z.email("Enter a valid e-mail address").max(200),
  phone: z.string().trim().min(6, "Enter a phone number").max(40).regex(/^[+0-9 ()-]*$/),
  organization: z.string().trim().max(160).default(""),
  street: z.string().trim().max(160).default(""),
  postalCode: z.string().trim().max(12).default(""),
  city: z.string().trim().max(80).default(""),
  notes: z.string().trim().max(2000).default(""),
  locale: z.string().max(10),
  privacyAck: z.literal(true, { message: "Please confirm that you have read the privacy statement" }),
  website: z.string().max(500).optional().default(""),
  startedAt: z.number().int(),
});

publicRentalsRouter.post(
  "/",
  limiter,
  ah(async (req, res) => {
    await rentalsEnabled();
    const b = requestSchema.parse(req.body);
    if (b.website || Date.now() - b.startedAt < MIN_FILL_MS) { res.status(201).json({ reference: null }); return; }
    if (b.deliveryMethod === "DELIVERY" && (!b.street || !b.postalCode || !b.city)) throw new z.ZodError([{ code: "custom", path: ["street"], message: "Enter the delivery address", input: b.street }]);
    const r = validPeriod(b.startsAt, b.endsAt);
    await rentableProduct(b.productId);
    const locale = (await enabledLocales()).includes(b.locale) ? b.locale : "nl";
    const email = b.email.toLowerCase();
    const booking = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({
        where: { email },
        create: { email, name: `${b.firstName} ${b.lastName}`, phone: b.phone, street: b.street || null, postalCode: b.postalCode || null, city: b.city || null, preferredLocale: locale },
        update: { phone: b.phone, preferredLocale: locale },
      });
      return createBooking(tx, {
        customerId: customer.id, productIds: [b.productId], ...r, deliveryMethod: b.deliveryMethod,
        deliveryAddress: b.deliveryMethod === "DELIVERY" ? { name: `${b.firstName} ${b.lastName}`, organization: b.organization, street: b.street, postalCode: b.postalCode, city: b.city, phone: b.phone } : null,
        customerNotes: b.notes || null, locale, source: "website", actorId: null,
      });
    });
    await notifyRental(booking, "rental.received", "REQUESTED", "", `rental:${booking.id}:received`);
    res.status(201).json({ reference: booking.reference });
  }),
);

/* ───── Portal ───── */

portalRentalsRouter.get(
  "/",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    const rows = s.customerId ? await prisma.rentalBooking.findMany({
      where: { customerId: s.customerId }, orderBy: { startsAt: "desc" }, take: 100,
      include: { items: { select: { productId: true } } },
    }) : [];
    const names = await productNames(rows.flatMap((r) => r.items.map((i) => i.productId)), req.auth!.user.locale);
    res.json({ items: rows.map((r) => ({ id: r.id, reference: r.reference, status: r.status, startsAt: r.startsAt, lastDay: lastDay(r.endsAt), products: r.items.map((i) => names.get(i.productId) ?? "") })) });
  }),
);

portalRentalsRouter.post(
  "/",
  ah(async (req, res) => {
    await rentalsEnabled();
    const s = await portalScope(req.auth!.user.id);
    if (!s.customerId) throw conflict("Your account is not linked to a customer record yet");
    const b = parseBody(z.object({
      productId: z.uuid(), startsAt: date, endsAt: date, deliveryMethod: z.enum(["DELIVERY", "PICKUP"]).default("DELIVERY"),
      street: z.string().trim().max(160).default(""), postalCode: z.string().trim().max(12).default(""), city: z.string().trim().max(80).default(""),
      phone: z.string().trim().max(40).default(""), notes: z.string().trim().max(2000).default(""),
    }), req);
    if (b.deliveryMethod === "DELIVERY" && (!b.street || !b.postalCode || !b.city)) throw badRequest("Enter the delivery address");
    const r = validPeriod(b.startsAt, b.endsAt);
    await rentableProduct(b.productId);
    const u = req.auth!.user;
    const booking = await prisma.$transaction((tx) => createBooking(tx, {
      customerId: s.customerId!, productIds: [b.productId], ...r, deliveryMethod: b.deliveryMethod,
      deliveryAddress: b.deliveryMethod === "DELIVERY" ? { name: `${u.firstName} ${u.lastName}`, street: b.street, postalCode: b.postalCode, city: b.city, phone: b.phone } : null,
      customerNotes: b.notes || null, locale: u.locale, source: "portal", actorId: u.id,
    }));
    await notifyRental(booking, "rental.received", "REQUESTED", "", `rental:${booking.id}:received`);
    await audit(req, "portal.rental_request", "rental", booking.id);
    res.status(201).json({ id: booking.id, reference: booking.reference });
  }),
);

async function portalBooking(req: Request) {
  const s = await portalScope(req.auth!.user.id);
  const b = await prisma.rentalBooking.findUnique({ where: { id: uuidParam(req) }, include: { items: true, history: { where: { isInternal: false }, orderBy: { createdAt: "desc" } } } });
  if (!b || b.customerId !== s.customerId) throw notFound("Rental");
  return b;
}

portalRentalsRouter.get(
  "/:id",
  ah(async (req, res) => {
    const b = await portalBooking(req);
    const names = await productNames(b.items.map((i) => i.productId), req.auth!.user.locale);
    const quotations = await prisma.quotation.findMany({ where: { sourceType: "RENTAL", sourceId: b.id, status: { in: ["SENT", "ACCEPTED", "DECLINED", "EXPIRED"] } }, select: { id: true, reference: true, status: true, totalCents: true } });
    res.json({
      id: b.id, reference: b.reference, status: b.status, startsAt: b.startsAt, lastDay: lastDay(b.endsAt), deliveryMethod: b.deliveryMethod, deliveryAddress: b.deliveryAddress,
      customerNotes: b.customerNotes, items: b.items.map((i) => ({ product: names.get(i.productId) ?? "" })), history: b.history.map((h) => ({ id: h.id, toStatus: h.toStatus, note: h.note, createdAt: h.createdAt })),
      quotations, canCancel: b.status === "REQUESTED" || b.status === "QUOTED",
    });
  }),
);

portalRentalsRouter.post(
  "/:id/cancel",
  ah(async (req, res) => {
    const b = await portalBooking(req);
    if (b.status !== "REQUESTED" && b.status !== "QUOTED") throw conflict("This rental is confirmed. Please call us to change or cancel it.");
    await prisma.$transaction([
      prisma.rentalBooking.update({ where: { id: b.id }, data: { status: "CANCELLED" } }),
      prisma.rentalStatusHistory.create({ data: { bookingId: b.id, fromStatus: b.status, toStatus: "CANCELLED", note: "Cancelled by customer", isInternal: false, actorId: req.auth!.user.id } }),
    ]);
    await audit(req, "portal.rental_cancel", "rental", b.id);
    res.json({ ok: true });
  }),
);

async function productNames(ids: string[], locale: string) {
  const rows = await prisma.productTranslation.findMany({ where: { productId: { in: [...new Set(ids)] } }, select: { productId: true, locale: true, name: true } });
  const m = new Map<string, string>();
  for (const id of new Set(ids)) m.set(id, (rows.find((r) => r.productId === id && r.locale === locale) ?? rows.find((r) => r.productId === id))?.name ?? "");
  return m;
}

/* ───── Admin ───── */

adminRentalsRouter.get(
  "/",
  requirePermission("rentals.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ status: z.string().max(30).optional(), view: z.enum(["open", "goingOut", "returnsDue", "all"]).default("open") }), req);
    const now = new Date();
    const soon = new Date(now.getTime() + 7 * 86_400_000);
    const where = {
      ...(f.status ? { status: f.status } : {}),
      ...(f.view === "open" && !f.status ? { status: { notIn: ["CLOSED", "CANCELLED"] } } : {}),
      ...(f.view === "goingOut" ? { status: "CONFIRMED", startsAt: { lte: soon } } : {}),
      ...(f.view === "returnsDue" ? { status: { in: ["OUT", "EXTENDED"] }, endsAt: { lte: soon } } : {}),
      ...(f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" as const } }, { customer: { name: { contains: f.q, mode: "insensitive" as const } } }, { customer: { email: { contains: f.q, mode: "insensitive" as const } } }] } : {}),
    };
    const [total, rows, counts] = await Promise.all([
      prisma.rentalBooking.count({ where }),
      prisma.rentalBooking.findMany({ where, orderBy: f.view === "returnsDue" ? { endsAt: "asc" } : { startsAt: "asc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, include: { customer: { select: { id: true, name: true, email: true } }, items: true } }),
      prisma.rentalBooking.groupBy({ by: ["status"], _count: true }),
    ]);
    const names = await productNames(rows.flatMap((r) => r.items.map((i) => i.productId)), "nl");
    res.json({
      ...paged(rows.map((r) => ({
        id: r.id, reference: r.reference, status: r.status, startsAt: r.startsAt, lastDay: lastDay(r.endsAt), deliveryMethod: r.deliveryMethod, customer: r.customer, createdAt: r.createdAt,
        products: r.items.map((i) => names.get(i.productId) ?? ""), allocated: r.items.every((i) => i.unitId),
        overdue: (r.status === "OUT" || r.status === "EXTENDED") && r.endsAt < now,
      })), total, f.page, f.pageSize),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    });
  }),
);

/** Units × reservations for a period: the rental planning board. */
adminRentalsRouter.get(
  "/calendar",
  requirePermission("rentals.view"),
  ah(async (req, res) => {
    const q = parseQuery(z.object({ from: date.optional(), days: z.coerce.number().int().min(7).max(92).default(28), productId: z.uuid().optional() }), req);
    const start = new Date(`${q.from ?? new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    const end = new Date(start.getTime() + q.days * 86_400_000);
    const units = await prisma.inventoryUnit.findMany({
      where: { purpose: "RENTAL", condition: { not: "RETIRED" }, ...(q.productId ? { productId: q.productId } : {}) },
      include: { reservations: { where: { releasedAt: null, startsAt: { lt: end }, endsAt: { gt: start } }, orderBy: { startsAt: "asc" } } },
      orderBy: [{ productId: "asc" }, { serialNumber: "asc" }],
    });
    const rentalIds = units.flatMap((u) => u.reservations.filter((r) => r.sourceType === "RENTAL").map((r) => r.sourceId));
    const serviceIds = units.flatMap((u) => u.reservations.filter((r) => r.sourceType === "SERVICE_REPLACEMENT").map((r) => r.sourceId));
    const [bookings, services, names] = await Promise.all([
      prisma.rentalBooking.findMany({ where: { id: { in: rentalIds } }, select: { id: true, reference: true, status: true, customer: { select: { name: true } } } }),
      prisma.serviceRequest.findMany({ where: { id: { in: serviceIds } }, select: { id: true, reference: true, customer: { select: { name: true } } } }),
      productNames(units.map((u) => u.productId), "nl"),
    ]);
    res.json({
      from: isoDay(start), days: q.days,
      units: units.map((u) => ({
        id: u.id, serialNumber: u.serialNumber, condition: u.condition, product: names.get(u.productId) ?? "", productId: u.productId,
        reservations: u.reservations.map((r) => {
          const b = bookings.find((x) => x.id === r.sourceId);
          const s = services.find((x) => x.id === r.sourceId);
          return { id: r.id, startsAt: r.startsAt, endsAt: r.endsAt, sourceType: r.sourceType, sourceId: r.sourceId, reference: b?.reference ?? s?.reference ?? "", customer: b?.customer.name ?? s?.customer.name ?? "", status: b?.status ?? null };
        }),
      })),
    });
  }),
);

adminRentalsRouter.post(
  "/",
  requirePermission("rentals.create"),
  ah(async (req, res) => {
    const b = parseBody(z.object({
      customerId: z.uuid(), productIds: z.array(z.uuid()).min(1).max(20), startsAt: date, endsAt: date,
      deliveryMethod: z.enum(["DELIVERY", "PICKUP"]).default("DELIVERY"),
      street: z.string().trim().max(160).default(""), postalCode: z.string().trim().max(12).default(""), city: z.string().trim().max(80).default(""), phone: z.string().trim().max(40).default(""),
      notes: z.string().trim().max(2000).default(""),
    }), req);
    const customer = await prisma.customer.findUnique({ where: { id: b.customerId } });
    if (!customer) throw badRequest("Unknown customer");
    const r = validPeriod(b.startsAt, b.endsAt);
    const products = await prisma.product.count({ where: { id: { in: b.productIds }, deletedAt: null } });
    if (products !== new Set(b.productIds).size) throw badRequest("Unknown product");
    const booking = await prisma.$transaction((tx) => createBooking(tx, {
      customerId: customer.id, productIds: b.productIds, ...r, deliveryMethod: b.deliveryMethod,
      deliveryAddress: b.deliveryMethod === "DELIVERY" ? { name: customer.name, street: b.street || customer.street || "", postalCode: b.postalCode || customer.postalCode || "", city: b.city || customer.city || "", phone: b.phone || customer.phone || "" } : null,
      customerNotes: b.notes || null, locale: customer.preferredLocale, source: "staff", actorId: req.auth!.user.id,
    }));
    await audit(req, "rental.create", "rental", booking.id);
    res.status(201).json({ id: booking.id, reference: booking.reference });
  }),
);

async function loadBooking(id: string) {
  const b = await prisma.rentalBooking.findUnique({ where: { id }, include: { items: true, returns: true, history: { orderBy: { createdAt: "desc" } }, customer: { select: { id: true, name: true, email: true, phone: true, userId: true } } } });
  if (!b) throw notFound("Rental");
  return b;
}

adminRentalsRouter.get(
  "/:id",
  requirePermission("rentals.view"),
  ah(async (req, res) => {
    const b = await loadBooking(uuidParam(req));
    const unitIds = b.items.map((i) => i.unitId).filter(Boolean) as string[];
    const [names, units, quotations, actors] = await Promise.all([
      productNames(b.items.map((i) => i.productId), "nl"),
      prisma.inventoryUnit.findMany({ where: { id: { in: unitIds } }, select: { id: true, serialNumber: true, condition: true } }),
      prisma.quotation.findMany({ where: { sourceType: "RENTAL", sourceId: b.id }, select: { id: true, reference: true, status: true, totalCents: true, version: true }, orderBy: { createdAt: "desc" } }),
      prisma.user.findMany({ where: { id: { in: [...new Set(b.history.map((h) => h.actorId).filter(Boolean))] as string[] } }, select: { id: true, firstName: true, lastName: true, type: true } }),
    ]);
    const next = ((WORKFLOWS.rental.transitions as Record<string, readonly string[]>)[b.status] ?? []);
    res.json({
      ...b, lastDay: lastDay(b.endsAt), next, canEdit: can(req, "rentals.edit"),
      items: b.items.map((i) => ({ ...i, product: names.get(i.productId) ?? "", unit: units.find((u) => u.id === i.unitId) ?? null, returned: b.returns.find((r) => r.unitId === i.unitId) ?? null })),
      quotations,
      history: b.history.map((h) => { const a = actors.find((x) => x.id === h.actorId); return { ...h, actor: a ? `${a.firstName} ${a.lastName}${a.type === "CUSTOMER" ? " (customer)" : ""}` : "System" }; }),
    });
  }),
);

/** Units of the item's product that are free for the booking period. */
adminRentalsRouter.get(
  "/:id/items/:itemId/units",
  requirePermission("rentals.view"),
  ah(async (req, res) => {
    const b = await loadBooking(uuidParam(req));
    const item = b.items.find((i) => i.id === uuidParam(req, "itemId"));
    if (!item) throw notFound("Item");
    const units = await freeUnits(prisma, item.productId, b.startsAt, b.endsAt, b.id);
    const taken = new Set(b.items.filter((i) => i.id !== item.id).map((i) => i.unitId));
    res.json({ items: units.filter((u) => !taken.has(u.id)).map((u) => ({ id: u.id, serialNumber: u.serialNumber, condition: u.condition, warehouse: u.warehouse?.name ?? null })) });
  }),
);

adminRentalsRouter.put(
  "/:id",
  requirePermission("rentals.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = await loadBooking(id);
    const body = parseBody(z.object({
      startsAt: date, endsAt: date, deliveryMethod: z.enum(["DELIVERY", "PICKUP"]), depositCents: z.number().int().min(0).max(10_000_000).nullable(),
      deliveryAddress: z.object({ name: z.string().max(160).default(""), street: z.string().max(160).default(""), postalCode: z.string().max(12).default(""), city: z.string().max(80).default(""), phone: z.string().max(40).default("") }).nullable(),
      internalNotes: z.string().trim().max(4000).default(""),
      items: z.array(z.object({ id: z.uuid(), rateCents: z.number().int().min(0).max(10_000_000).nullable(), ratePeriod: z.enum(["DAY", "WEEK", "MONTH"]).nullable() })).default([]),
    }), req);
    const dateChange = isoDay(b.startsAt) !== body.startsAt || isoDay(lastDay(b.endsAt)) !== body.endsAt;
    if (dateChange && !["REQUESTED", "QUOTED"].includes(b.status)) throw conflict("The period of a confirmed rental changes through “Extend”");
    const r = dateChange ? validPeriod(body.startsAt, body.endsAt) : { startsAt: b.startsAt, endsAt: b.endsAt };
    await prisma.$transaction(async (tx) => {
      await tx.rentalBooking.update({ where: { id }, data: { ...r, deliveryMethod: body.deliveryMethod, depositCents: body.depositCents, deliveryAddress: body.deliveryAddress ?? undefined, internalNotes: body.internalNotes || null } });
      // A new period may make allocated units unavailable: they are released for re-allocation.
      if (dateChange) await tx.rentalItem.updateMany({ where: { bookingId: id }, data: { unitId: null } });
      for (const it of body.items) await tx.rentalItem.updateMany({ where: { id: it.id, bookingId: id }, data: { rateCents: it.rateCents, ratePeriod: it.ratePeriod } });
    });
    await audit(req, "rental.update", "rental", id, { dateChange });
    res.json({ ok: true });
  }),
);

adminRentalsRouter.post(
  "/:id/items",
  requirePermission("rentals.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = await loadBooking(id);
    if (!["REQUESTED", "QUOTED"].includes(b.status)) throw conflict("Items can only be changed before confirmation");
    const { productId } = parseBody(z.object({ productId: z.uuid() }), req);
    if (!(await prisma.product.findFirst({ where: { id: productId, deletedAt: null } }))) throw badRequest("Unknown product");
    await prisma.rentalItem.create({ data: { bookingId: id, productId } });
    res.status(201).json({ ok: true });
  }),
);

adminRentalsRouter.delete(
  "/:id/items/:itemId",
  requirePermission("rentals.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = await loadBooking(id);
    if (!["REQUESTED", "QUOTED"].includes(b.status)) throw conflict("Items can only be changed before confirmation");
    if (b.items.length <= 1) throw conflict("A rental needs at least one item");
    await prisma.rentalItem.deleteMany({ where: { id: uuidParam(req, "itemId"), bookingId: id } });
    res.status(204).end();
  }),
);

adminRentalsRouter.put(
  "/:id/items/:itemId/unit",
  requirePermission("rentals.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = await loadBooking(id);
    if (!["REQUESTED", "QUOTED"].includes(b.status)) throw conflict("Units are allocated before confirmation");
    const item = b.items.find((i) => i.id === uuidParam(req, "itemId"));
    if (!item) throw notFound("Item");
    const { unitId } = parseBody(z.object({ unitId: z.uuid().nullable() }), req);
    if (unitId) {
      const free = await freeUnits(prisma, item.productId, b.startsAt, b.endsAt, b.id);
      if (!free.some((u) => u.id === unitId)) throw conflict("This unit is not available for the whole period");
      if (b.items.some((i) => i.id !== item.id && i.unitId === unitId)) throw conflict("This unit is already on this booking");
    }
    await prisma.rentalItem.update({ where: { id: item.id }, data: { unitId } });
    res.json({ ok: true });
  }),
);

adminRentalsRouter.post(
  "/:id/transition",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const body = parseBody(z.object({
      to: z.string().max(30),
      note: z.string().trim().max(2000).default(""),
      notifyCustomer: z.boolean().default(false),
      endsAt: date.optional(),
      inspection: z.array(z.object({ unitId: z.uuid(), ok: z.boolean(), notes: z.string().trim().max(1000).default("") })).optional(),
    }), req);
    const b = await loadBooking(id);
    if (!canTransition("rental", b.status, body.to)) throw conflict(`A rental cannot move from ${b.status} to ${body.to}`);
    assertCan(req, "rentals.transition");
    const actor = req.auth!.user.id;
    const now = new Date();
    const unitIds = b.items.map((i) => i.unitId).filter(Boolean) as string[];
    let endsAt = b.endsAt;

    if (body.to === "CONFIRMED" && b.items.some((i) => !i.unitId)) throw badRequest("Allocate a unit to every item first");
    if ((body.to === "CANCELLED" || body.to === "DAMAGE_REPORTED") && !body.note) throw badRequest("Add a note explaining why");
    if (body.to === "EXTENDED") {
      if (!body.endsAt) throw badRequest("Choose the new end date");
      endsAt = toRange(isoDay(b.startsAt), body.endsAt).endsAt;
      if (endsAt <= b.endsAt) throw badRequest("The new end date must be later than the current one");
    }
    if (body.to === "INSPECTED") {
      const returned = b.returns.map((r) => r.unitId);
      if (!body.inspection || returned.some((u) => !body.inspection!.some((x) => x.unitId === u))) throw badRequest("Record the inspection of every returned unit");
    }

    try {
      await prisma.$transaction(async (tx) => {
        if (body.to === "CONFIRMED") {
          for (const unitId of unitIds) {
            await tx.equipmentReservation.create({ data: { unitId, startsAt: b.startsAt, endsAt: b.endsAt, sourceType: "RENTAL", sourceId: id } });
            await tx.stockMovement.create({ data: { unitId, type: "RESERVATION", reference: b.reference, actorId: actor } });
          }
        }
        if (body.to === "EXTENDED") {
          await tx.equipmentReservation.updateMany({ where: { sourceType: "RENTAL", sourceId: id, releasedAt: null }, data: { endsAt } });
        }
        if (body.to === "OUT") {
          for (const unitId of unitIds) {
            const before = await tx.inventoryUnit.findUniqueOrThrow({ where: { id: unitId }, select: { condition: true } });
            const u = await tx.inventoryUnit.update({ where: { id: unitId }, data: { condition: "RENTED" } });
            await tx.stockMovement.create({ data: { unitId, type: "RENTAL_OUT", reference: b.reference, actorId: actor } });
            await recordEvent(tx, { unitId, type: "CONDITION_CHANGED", actorId: actor, data: { from: before.condition, to: "RENTED", context: `Rental ${b.reference}` } });
            await recomputeAvailability(u.productId, tx);
          }
        }
        if (body.to === "RETURNED") {
          for (const unitId of unitIds) {
            // Awaiting inspection: not rentable until checked.
            const u = await tx.inventoryUnit.update({ where: { id: unitId }, data: { condition: "IN_MAINTENANCE" } });
            await tx.stockMovement.create({ data: { unitId, type: "RENTAL_RETURN", reference: b.reference, actorId: actor } });
            await recordEvent(tx, { unitId, type: "CONDITION_CHANGED", actorId: actor, data: { from: "RENTED", to: "IN_MAINTENANCE", context: `Returned from rental ${b.reference}, awaiting inspection` } });
            await tx.rentalReturn.create({ data: { bookingId: id, unitId, returnedAt: now } });
            await recomputeAvailability(u.productId, tx);
          }
          await tx.equipmentReservation.updateMany({ where: { sourceType: "RENTAL", sourceId: id, releasedAt: null }, data: { releasedAt: now } });
        }
        if (body.to === "INSPECTED") {
          for (const x of body.inspection!) {
            await tx.rentalReturn.updateMany({ where: { bookingId: id, unitId: x.unitId }, data: { inspection: { ok: x.ok, notes: x.notes }, damage: x.ok ? null : x.notes || "Damage", inspectedBy: actor } });
            const u = await tx.inventoryUnit.update({ where: { id: x.unitId }, data: { condition: x.ok ? "AVAILABLE" : "DAMAGED", notes: x.ok ? undefined : x.notes || undefined } });
            await tx.stockMovement.create({ data: { unitId: x.unitId, type: x.ok ? "MAINTENANCE_OUT" : "ADJUSTMENT", reference: b.reference, actorId: actor } });
            await recordEvent(tx, { unitId: x.unitId, type: "CONDITION_CHANGED", actorId: actor, data: { from: "IN_MAINTENANCE", to: x.ok ? "AVAILABLE" : "DAMAGED", context: `Inspection after rental ${b.reference}${x.ok ? "" : ": damage found"}` } });
            await recomputeAvailability(u.productId, tx);
          }
        }
        if (body.to === "CANCELLED") {
          await tx.equipmentReservation.updateMany({ where: { sourceType: "RENTAL", sourceId: id, releasedAt: null }, data: { releasedAt: now } });
        }
        await tx.rentalBooking.update({ where: { id }, data: { status: body.to, endsAt } });
        await tx.rentalStatusHistory.create({ data: { bookingId: id, fromStatus: b.status, toStatus: body.to, note: body.note || (body.to === "EXTENDED" ? `Extended until ${body.endsAt}` : null), isInternal: !body.notifyCustomer, actorId: actor } });
      });
      notifyEventsSoon();
    } catch (e) {
      if (isReservationOverlap(e)) throw conflict(body.to === "EXTENDED" ? "A unit is booked by someone else in the extra period. Swap the unit or choose an earlier date." : "A unit was booked by someone else in the meantime. Allocate another unit.");
      throw e;
    }
    await audit(req, "rental.transition", "rental", id, { from: b.status, to: body.to });
    if (body.notifyCustomer) await notifyRental({ ...b, endsAt }, "rental.update", body.to, body.note, `rental:${id}:${body.to}:${now.getTime()}`);
    res.json({ ok: true });
  }),
);
