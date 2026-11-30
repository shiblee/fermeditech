// Holiday oxygen (spec §13–14): public 5-step request, portal view, admin coordination.
import { Router, type Request, type Response } from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { canTransition, WORKFLOWS } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, AppError, badRequest, conflict, isReservationOverlap, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, can, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { nextReference } from "../../core/reference.js";
import { privateDir } from "../../core/storage.js";
import { enabledLocales } from "../languages/service.js";
import { getSettingsMap } from "../settings/service.js";
import { portalScope } from "../devices/service.js";
import { ACCOMMODATION_TYPES, coverage, EQUIPMENT_TYPES, generateTravelDocument, notifyHoliday, reservationWindow, RETENTION_DAYS_AFTER_TRAVEL } from "./service.js";

export const publicHolidayRouter = Router();
export const portalHolidayRouter = Router();
export const adminHolidayRouter = Router();
export const adminDestinationsRouter = Router();

const DAY = 86_400_000;
const MAX_TRIP_DAYS = 120;
const date = z.iso.date();
const limiter = rateLimit({ windowMs: 10 * 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please call us instead." } } });
const country = z.string().trim().length(2).transform((c) => c.toUpperCase());
const custom = (path: string, message: string) => new z.ZodError([{ code: "custom", path: [path], message, input: null }]);

/* ───── Public ───── */

publicHolidayRouter.get(
  "/destinations",
  ah(async (req, res) => {
    const locale = req.query.locale === "en" ? "en" : "nl";
    const rows = await prisma.serviceDestination.findMany({ orderBy: [{ country: "asc" }, { region: "asc" }] });
    res.set("Cache-Control", "public, max-age=300");
    res.json({ items: rows.map((d) => ({ country: d.country, region: d.region, isCovered: d.isCovered, leadTimeDays: d.leadTimeDays, note: ((d.notes ?? {}) as Record<string, string>)[locale] ?? "" })) });
  }),
);

const requestSchema = z.object({
  destinationCountry: country,
  destinationRegion: z.string().trim().max(80).default(""),
  destinationCity: z.string().trim().min(1, "Enter the town or city").max(120),
  accommodationName: z.string().trim().max(160).default(""),
  street: z.string().trim().min(1, "Enter the address where you are staying").max(160),
  postalCode: z.string().trim().max(20).default(""),
  accommodationPhone: z.string().trim().max(40).default(""),
  accommodationType: z.enum(ACCOMMODATION_TYPES),
  travelFrom: date,
  travelTo: date,
  arrivalTime: z.string().trim().max(20).default(""),
  departureTime: z.string().trim().max(20).default(""),
  isFlying: z.boolean().default(false),
  equipment: z.array(z.object({ type: z.enum(EQUIPMENT_TYPES), quantity: z.number().int().min(1).max(20), note: z.string().trim().max(300).default("") })).min(1, "Choose the equipment you need").max(10),
  flowRate: z.string().trim().max(40).default(""),
  existingDevice: z.string().trim().max(200).default(""),
  hcpConfirmed: z.literal(true, { message: "Please confirm that your healthcare professional has set your oxygen needs" }),
  healthDataConsent: z.literal(true, { message: "We need your explicit consent to process information about your oxygen use" }),
  notes: z.string().trim().max(2000).default(""),
  firstName: z.string().trim().min(1, "Enter your first name").max(80),
  lastName: z.string().trim().min(1, "Enter your last name").max(80),
  email: z.email("Enter a valid e-mail address").max(200),
  phone: z.string().trim().min(6, "Enter a phone number").max(40).regex(/^[+0-9 ()-]*$/),
  locale: z.string().max(10),
  privacyAck: z.literal(true, { message: "Please confirm that you have read the privacy statement" }),
  website: z.string().max(500).optional().default(""),
  startedAt: z.number().int(),
});

function checkTrip(from: string, to: string) {
  const today = new Date().toISOString().slice(0, 10);
  if (from < today) throw custom("travelFrom", "The departure date must be in the future");
  if (to < from) throw custom("travelTo", "The return date must be on or after the departure date");
  if ((Date.parse(to) - Date.parse(from)) / DAY > MAX_TRIP_DAYS) throw custom("travelTo", "Stays longer than 4 months are arranged separately; please call us");
}

publicHolidayRouter.post(
  "/",
  limiter,
  ah(async (req, res) => {
    if (!(await getSettingsMap(["features"])).features?.holidayDelivery) throw new AppError(403, "FEATURE_DISABLED", "Online holiday requests are not available. Please call us.");
    const b = requestSchema.parse(req.body);
    if (b.website || Date.now() - b.startedAt < 5000) { res.status(201).json({ reference: null }); return; }
    checkTrip(b.travelFrom, b.travelTo);
    const locale = (await enabledLocales()).includes(b.locale) ? b.locale : "nl";
    const email = b.email.toLowerCase();
    const cov = await coverage(b.destinationCountry, b.destinationRegion || null);
    const daysAhead = Math.floor((Date.parse(b.travelFrom) - Date.now()) / DAY);
    const now = new Date();
    const h = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({
        where: { email },
        create: { email, name: `${b.firstName} ${b.lastName}`, phone: b.phone, preferredLocale: locale },
        update: { phone: b.phone, preferredLocale: locale },
      });
      const travelTo = new Date(`${b.travelTo}T00:00:00Z`);
      const created = await tx.holidayRequest.create({
        data: {
          reference: await nextReference(tx, "HOL"), customerId: customer.id, status: "SUBMITTED",
          destinationCountry: b.destinationCountry, destinationCity: b.destinationCity,
          destinationAddress: { region: b.destinationRegion, accommodationName: b.accommodationName, street: b.street, postalCode: b.postalCode, phone: b.accommodationPhone },
          accommodationType: b.accommodationType, travelFrom: new Date(`${b.travelFrom}T00:00:00Z`), travelTo,
          arrivalTime: b.arrivalTime || null, departureTime: b.departureTime || null, isFlying: b.isFlying,
          equipment: { items: b.equipment, flowRate: b.flowRate }, existingDevice: b.existingDevice || null, hcpConfirmed: true,
          notes: b.notes || null, healthDataConsentAt: now, privacyAckAt: now, locale, source: "website",
          retentionUntil: new Date(travelTo.getTime() + RETENTION_DAYS_AFTER_TRAVEL * DAY),
        },
      });
      await tx.holidayStatusHistory.create({ data: { requestId: created.id, toStatus: "SUBMITTED", note: "Received via website", isInternal: false } });
      if (!cov.covered) await tx.holidayStatusHistory.create({ data: { requestId: created.id, toStatus: "SUBMITTED", note: "Destination not in the standard delivery area: handle case by case", isInternal: true } });
      if (cov.leadTimeDays && daysAhead < cov.leadTimeDays) await tx.holidayStatusHistory.create({ data: { requestId: created.id, toStatus: "SUBMITTED", note: `Short notice: ${daysAhead} days before departure (lead time ${cov.leadTimeDays} days)`, isInternal: true } });
      return created;
    });
    await prisma.consentRecord.create({ data: { subjectKey: h.customerId, purpose: "NECESSARY", granted: true, policyVersion: "holiday-health-data-art9" } });
    await notifyHoliday(h, "holiday.received", "SUBMITTED", "", `holiday:${h.id}:received`);
    res.status(201).json({ reference: h.reference, covered: cov.covered, shortNotice: Boolean(cov.leadTimeDays && daysAhead < cov.leadTimeDays) });
  }),
);

/* ───── Portal ───── */

const VISIBLE_DOC_STATUSES = ["EQUIPMENT_RESERVED", "DELIVERY_SCHEDULED", "DELIVERED", "COLLECTION", "COMPLETED"];

portalHolidayRouter.get(
  "/",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    const rows = s.customerId ? await prisma.holidayRequest.findMany({ where: { customerId: s.customerId }, orderBy: { travelFrom: "desc" }, take: 50 }) : [];
    res.json({ items: rows.map((h) => ({ id: h.id, reference: h.reference, status: h.status, destinationCountry: h.destinationCountry, destinationCity: h.destinationCity, travelFrom: h.travelFrom, travelTo: h.travelTo })) });
  }),
);

async function portalRequest(req: Request) {
  const s = await portalScope(req.auth!.user.id);
  const h = await prisma.holidayRequest.findUnique({ where: { id: uuidParam(req) }, include: { history: { where: { isInternal: false }, orderBy: { createdAt: "desc" } }, schedules: { orderBy: { plannedAt: "asc" } }, documents: true } });
  if (!h || h.customerId !== s.customerId) throw notFound("Request");
  return h;
}

portalHolidayRouter.get(
  "/:id",
  ah(async (req, res) => {
    const h = await portalRequest(req);
    const quotations = await prisma.quotation.findMany({ where: { sourceType: "HOLIDAY", sourceId: h.id, status: { in: ["SENT", "ACCEPTED", "DECLINED", "EXPIRED"] } }, select: { id: true, reference: true, status: true, totalCents: true } });
    const { internalNotes: _n, ...rest } = h;
    res.json({
      ...rest,
      history: h.history.map((x) => ({ id: x.id, toStatus: x.toStatus, note: x.note, createdAt: x.createdAt })),
      schedules: h.schedules.map((x) => ({ id: x.id, kind: x.kind, plannedAt: x.plannedAt, doneAt: x.doneAt })),
      documents: VISIBLE_DOC_STATUSES.includes(h.status) ? h.documents.map((d) => ({ id: d.id, kind: d.kind, locale: d.locale, createdAt: d.createdAt })) : [],
      quotations, canCancel: ["SUBMITTED", "REQUIREMENTS_REVIEW", "AVAILABILITY_CONFIRMED", "QUOTATION"].includes(h.status),
    });
  }),
);

async function sendDocument(res: Response, d: { fileKey: string | null; kind: string }, reference: string) {
  if (!d.fileKey) throw notFound("Document");
  const pdf = await readFile(path.join(privateDir, d.fileKey));
  res.set("Content-Type", "application/pdf");
  res.set("Content-Disposition", `inline; filename="${reference}-${d.kind.toLowerCase()}.pdf"`);
  res.set("Cache-Control", "private, no-store");
  res.send(pdf);
}

portalHolidayRouter.get(
  "/:id/documents/:docId",
  ah(async (req, res) => {
    const h = await portalRequest(req);
    if (!VISIBLE_DOC_STATUSES.includes(h.status)) throw notFound("Document");
    const d = h.documents.find((x) => x.id === uuidParam(req, "docId"));
    if (!d) throw notFound("Document");
    await audit(req, "portal.travel_document", "holiday", h.id, { docId: d.id });
    await sendDocument(res, d, h.reference);
  }),
);

portalHolidayRouter.post(
  "/:id/cancel",
  ah(async (req, res) => {
    const h = await portalRequest(req);
    if (!["SUBMITTED", "REQUIREMENTS_REVIEW", "AVAILABILITY_CONFIRMED", "QUOTATION"].includes(h.status)) throw conflict("Equipment is already reserved. Please call us to cancel.");
    await prisma.$transaction([
      prisma.holidayRequest.update({ where: { id: h.id }, data: { status: "CANCELLED" } }),
      prisma.holidayStatusHistory.create({ data: { requestId: h.id, fromStatus: h.status, toStatus: "CANCELLED", note: "Cancelled by customer", isInternal: false, actorId: req.auth!.user.id } }),
    ]);
    await audit(req, "portal.holiday_cancel", "holiday", h.id);
    res.json({ ok: true });
  }),
);

/* ───── Admin: destinations ───── */

const destinationInput = z.object({
  country, region: z.string().trim().max(80).nullable().default(null).transform((r) => r || null),
  isCovered: z.boolean(), leadTimeDays: z.number().int().min(0).max(180).nullable().default(null), partnerName: z.string().trim().max(160).nullable().default(null).transform((p) => p || null),
  notes: z.object({ nl: z.string().trim().max(500).default(""), en: z.string().trim().max(500).default("") }).default({ nl: "", en: "" }),
});

adminDestinationsRouter.get("/", requirePermission("destinations.view"), ah(async (_req, res) => {
  res.json({ items: await prisma.serviceDestination.findMany({ orderBy: [{ country: "asc" }, { region: "asc" }] }) });
}));
adminDestinationsRouter.post("/", requirePermission("destinations.create"), ah(async (req, res) => {
  const d = await prisma.serviceDestination.create({ data: parseBody(destinationInput, req) });
  await audit(req, "destination.create", "destination", d.id);
  res.status(201).json(d);
}));
adminDestinationsRouter.put("/:id", requirePermission("destinations.edit"), ah(async (req, res) => {
  const id = uuidParam(req);
  const r = await prisma.serviceDestination.updateMany({ where: { id }, data: parseBody(destinationInput, req) });
  if (!r.count) throw notFound("Destination");
  await audit(req, "destination.update", "destination", id);
  res.json({ ok: true });
}));
adminDestinationsRouter.delete("/:id", requirePermission("destinations.delete"), ah(async (req, res) => {
  const id = uuidParam(req);
  await prisma.serviceDestination.deleteMany({ where: { id } });
  await audit(req, "destination.delete", "destination", id);
  res.status(204).end();
}));

/* ───── Admin: requests ───── */

adminHolidayRouter.get(
  "/",
  requirePermission("holiday.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ status: z.string().max(30).optional(), view: z.enum(["open", "departing", "all"]).default("open") }), req);
    const soon = new Date(Date.now() + 14 * DAY);
    const where = {
      ...(f.status ? { status: f.status } : f.view === "open" ? { status: { notIn: ["COMPLETED", "DECLINED", "CANCELLED"] } } : {}),
      ...(f.view === "departing" ? { travelFrom: { lte: soon, gte: new Date(Date.now() - DAY) }, status: { notIn: ["DECLINED", "CANCELLED"] } } : {}),
      ...(f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" as const } }, { destinationCity: { contains: f.q, mode: "insensitive" as const } }, { customer: { name: { contains: f.q, mode: "insensitive" as const } } }, { customer: { email: { contains: f.q, mode: "insensitive" as const } } }] } : {}),
    };
    const [total, rows, counts] = await Promise.all([
      prisma.holidayRequest.count({ where }),
      prisma.holidayRequest.findMany({ where, orderBy: { travelFrom: "asc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, include: { customer: { select: { id: true, name: true, email: true } } } }),
      prisma.holidayRequest.groupBy({ by: ["status"], _count: true }),
    ]);
    const destinations = await prisma.serviceDestination.findMany();
    const covered = (c: string, region: string | undefined) => (destinations.find((d) => d.country === c && region && d.region?.toLowerCase() === region.toLowerCase()) ?? destinations.find((d) => d.country === c && !d.region))?.isCovered ?? false;
    res.json({
      ...paged(rows.map((h) => ({
        id: h.id, reference: h.reference, status: h.status, customer: h.customer, destinationCountry: h.destinationCountry, destinationCity: h.destinationCity,
        travelFrom: h.travelFrom, travelTo: h.travelTo, isFlying: h.isFlying, createdAt: h.createdAt,
        covered: covered(h.destinationCountry, (h.destinationAddress as Record<string, string>).region),
        daysToDeparture: Math.ceil((h.travelFrom.getTime() - Date.now()) / DAY),
      })), total, f.page, f.pageSize),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    });
  }),
);

async function loadRequest(id: string) {
  const h = await prisma.holidayRequest.findUnique({
    where: { id },
    include: { customer: { select: { id: true, name: true, email: true, phone: true, userId: true } }, schedules: { orderBy: { plannedAt: "asc" } }, documents: { orderBy: { createdAt: "desc" } }, history: { orderBy: { createdAt: "desc" } } },
  });
  if (!h) throw notFound("Request");
  return h;
}

adminHolidayRouter.get(
  "/:id",
  requirePermission("holiday.view"),
  ah(async (req, res) => {
    const h = await loadRequest(uuidParam(req));
    const [cov, reservations, quotations, actors] = await Promise.all([
      coverage(h.destinationCountry, (h.destinationAddress as Record<string, string>).region),
      prisma.equipmentReservation.findMany({ where: { sourceType: "HOLIDAY", sourceId: h.id }, include: { unit: { include: { product: { include: { translations: { where: { locale: "nl" } } } } } } } }),
      prisma.quotation.findMany({ where: { sourceType: "HOLIDAY", sourceId: h.id }, select: { id: true, reference: true, status: true, totalCents: true }, orderBy: { createdAt: "desc" } }),
      prisma.user.findMany({ where: { id: { in: [...new Set(h.history.map((x) => x.actorId).filter(Boolean))] as string[] } }, select: { id: true, firstName: true, lastName: true, type: true } }),
    ]);
    await audit(req, "holiday.view", "holiday", h.id); // contains health-related data (spec §32)
    res.json({
      ...h, coverage: { covered: cov.covered, leadTimeDays: cov.leadTimeDays, partnerName: cov.destination?.partnerName ?? null },
      next: (WORKFLOWS.holiday.transitions as Record<string, readonly string[]>)[h.status] ?? [],
      window: reservationWindow(h.travelFrom, h.travelTo),
      reservations: reservations.map((r) => ({ id: r.id, unitId: r.unitId, serialNumber: r.unit.serialNumber, product: r.unit.product.translations[0]?.name ?? "", startsAt: r.startsAt, endsAt: r.endsAt, releasedAt: r.releasedAt })),
      quotations,
      history: h.history.map((x) => { const a = actors.find((u) => u.id === x.actorId); return { ...x, actor: a ? `${a.firstName} ${a.lastName}${a.type === "CUSTOMER" ? " (customer)" : ""}` : "System" }; }),
      can: { transition: can(req, "holiday.transition"), edit: can(req, "holiday.edit") },
    });
  }),
);

/** Units free for the whole delivery-to-collection window. */
adminHolidayRouter.get(
  "/:id/units",
  requirePermission("holiday.view"),
  ah(async (req, res) => {
    const h = await loadRequest(uuidParam(req));
    const w = reservationWindow(h.travelFrom, h.travelTo);
    const units = await prisma.inventoryUnit.findMany({
      where: { purpose: { in: ["RENTAL", "LOAN"] }, condition: { in: ["AVAILABLE", "RESERVED", "RENTED"] }, reservations: { none: { releasedAt: null, startsAt: { lt: w.endsAt }, endsAt: { gt: w.startsAt } } } },
      include: { product: { include: { translations: { where: { locale: "nl" } } } }, warehouse: { select: { name: true } } },
      orderBy: [{ productId: "asc" }, { serialNumber: "asc" }],
      take: 200,
    });
    res.json({ items: units.map((u) => ({ id: u.id, serialNumber: u.serialNumber, product: u.product.translations[0]?.name ?? "", warehouse: u.warehouse?.name ?? null })) });
  }),
);

adminHolidayRouter.put(
  "/:id/notes",
  requirePermission("holiday.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { internalNotes } = parseBody(z.object({ internalNotes: z.string().trim().max(4000) }), req);
    await prisma.holidayRequest.update({ where: { id }, data: { internalNotes: internalNotes || null } });
    res.json({ ok: true });
  }),
);

adminHolidayRouter.post(
  "/:id/schedules",
  requirePermission("holiday.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const h = await loadRequest(id);
    const b = parseBody(z.object({ kind: z.enum(["DELIVERY", "COLLECTION"]), plannedAt: z.iso.datetime({ offset: true }), carrier: z.string().trim().max(120).default(""), notes: z.string().trim().max(1000).default("") }), req);
    const at = new Date(b.plannedAt);
    if (b.kind === "DELIVERY" && at.getTime() > h.travelFrom.getTime() + DAY) throw badRequest("Delivery must be planned no later than the arrival day");
    if (b.kind === "COLLECTION" && at < h.travelTo) throw badRequest("Collection must be planned on or after the departure day");
    const sched = await prisma.deliverySchedule.create({ data: { requestId: id, kind: b.kind, plannedAt: at, carrier: b.carrier || null, notes: b.notes || null } });
    await audit(req, "holiday.schedule", "holiday", id, { kind: b.kind, plannedAt: at });
    res.status(201).json(sched);
  }),
);

adminHolidayRouter.delete(
  "/:id/schedules/:scheduleId",
  requirePermission("holiday.edit"),
  ah(async (req, res) => {
    const r = await prisma.deliverySchedule.deleteMany({ where: { id: uuidParam(req, "scheduleId"), requestId: uuidParam(req), doneAt: null } });
    if (!r.count) throw notFound("Schedule");
    res.status(204).end();
  }),
);

adminHolidayRouter.post(
  "/:id/transition",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({ to: z.string().max(30), note: z.string().trim().max(2000).default(""), notifyCustomer: z.boolean().default(false), unitIds: z.array(z.uuid()).max(10).optional() }), req);
    const h = await loadRequest(id);
    assertCan(req, "holiday.transition");
    if (!canTransition("holiday", h.status, b.to)) throw conflict(`A request cannot move from ${h.status} to ${b.to}`);
    const cov = await coverage(h.destinationCountry, (h.destinationAddress as Record<string, string>).region);
    // Spec §13: availability for uncovered destinations is never confirmed without a recorded arrangement.
    if (b.to === "AVAILABILITY_CONFIRMED" && !cov.covered && !b.note) throw badRequest("This destination is not in the standard delivery area. Note how delivery is arranged (e.g. partner and contact) before confirming.");
    if (["DECLINED", "CANCELLED"].includes(b.to) && !b.note) throw badRequest("Add a note explaining why");
    if (b.to === "EQUIPMENT_RESERVED" && !b.unitIds?.length) throw badRequest("Choose the units to reserve");
    if (b.to === "DELIVERY_SCHEDULED" && !h.schedules.some((s) => s.kind === "DELIVERY")) throw badRequest("Plan the delivery first");
    if (b.to === "COLLECTION" && !h.schedules.some((s) => s.kind === "COLLECTION")) throw badRequest("Plan the collection first");
    const actor = req.auth!.user.id;
    const now = new Date();
    const w = reservationWindow(h.travelFrom, h.travelTo);
    try {
      await prisma.$transaction(async (tx) => {
        if (b.to === "EQUIPMENT_RESERVED") {
          for (const unitId of b.unitIds!) {
            await tx.equipmentReservation.create({ data: { unitId, startsAt: w.startsAt, endsAt: w.endsAt, sourceType: "HOLIDAY", sourceId: id } });
            await tx.stockMovement.create({ data: { unitId, type: "RESERVATION", reference: h.reference, actorId: actor } });
          }
        }
        if (b.to === "DELIVERED") await tx.deliverySchedule.updateMany({ where: { requestId: id, kind: "DELIVERY", doneAt: null }, data: { doneAt: now } });
        if (b.to === "COMPLETED") await tx.deliverySchedule.updateMany({ where: { requestId: id, kind: "COLLECTION", doneAt: null }, data: { doneAt: now } });
        if (["COMPLETED", "DECLINED", "CANCELLED"].includes(b.to)) {
          const open = await tx.equipmentReservation.findMany({ where: { sourceType: "HOLIDAY", sourceId: id, releasedAt: null } });
          for (const r of open) {
            await tx.equipmentReservation.update({ where: { id: r.id }, data: { releasedAt: now } });
            await tx.stockMovement.create({ data: { unitId: r.unitId, type: "RELEASE", reference: h.reference, actorId: actor } });
          }
        }
        await tx.holidayRequest.update({ where: { id }, data: { status: b.to } });
        await tx.holidayStatusHistory.create({ data: { requestId: id, fromStatus: h.status, toStatus: b.to, note: b.note || null, isInternal: !b.notifyCustomer, actorId: actor } });
      });
    } catch (e) {
      if (isReservationOverlap(e)) throw conflict("A unit is already reserved in this period. Choose another unit.");
      throw e;
    }
    await audit(req, "holiday.transition", "holiday", id, { from: h.status, to: b.to });
    if (b.notifyCustomer) await notifyHoliday(h, "holiday.update", b.to, b.note, `holiday:${id}:${b.to}:${now.getTime()}`);
    res.json({ ok: true });
  }),
);

adminHolidayRouter.post(
  "/:id/documents",
  requirePermission("holiday.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { kind, locale } = parseBody(z.object({ kind: z.enum(["CUSTOMS_DECLARATION", "EQUIPMENT_ID"]), locale: z.enum(["nl", "en"]).default("en") }), req);
    try {
      const d = await generateTravelDocument(id, kind, locale, req.auth!.user.id);
      await audit(req, "holiday.document_generate", "holiday", id, { kind, locale });
      res.status(201).json({ id: d.id });
    } catch (e) {
      if ((e as Error).message === "NO_EQUIPMENT") throw conflict("Reserve the equipment first: documents are generated from the reserved units' verified serial numbers");
      throw e;
    }
  }),
);

adminHolidayRouter.get(
  "/:id/documents/:docId",
  requirePermission("holiday.view"),
  ah(async (req, res) => {
    const h = await loadRequest(uuidParam(req));
    const d = h.documents.find((x) => x.id === uuidParam(req, "docId"));
    if (!d) throw notFound("Document");
    await sendDocument(res, d, h.reference);
  }),
);
