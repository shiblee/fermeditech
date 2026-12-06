// Holiday oxygen (spec §13–14): public request form, admin list and status workflow.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { HOLIDAY_STATUSES } from "@fermeditech/shared";
import { contactOf, contactSearch } from "../../core/contact.js";
import { prisma } from "../../core/db.js";
import { ah, AppError, badRequest, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { can, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { nextReference } from "../../core/reference.js";
import { enabledLocales } from "../languages/service.js";
import { getSettingsMap } from "../settings/service.js";
import { ACCOMMODATION_TYPES, coverage, EQUIPMENT_TYPES, notifyHoliday, RETENTION_DAYS_AFTER_TRAVEL } from "./service.js";

export const publicHolidayRouter = Router();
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
  destinationCountry: z.union([z.literal(""), country]).default(""), // no longer asked on the website form
  destinationRegion: z.string().trim().max(80).default(""),
  destinationCity: z.string().trim().max(120).default(""), // the website form no longer asks for the address
  accommodationName: z.string().trim().max(160).default(""),
  street: z.string().trim().max(160).default(""),
  postalCode: z.string().trim().max(20).default(""),
  accommodationPhone: z.string().trim().max(40).default(""),
  accommodationType: z.enum(ACCOMMODATION_TYPES).default("OTHER"), // no longer asked on the website form
  travelFrom: date,
  travelTo: date,
  arrivalTime: z.string().trim().max(20).default(""),
  departureTime: z.string().trim().max(20).default(""),
  isFlying: z.boolean().default(false),
  equipment: z.array(z.object({ type: z.enum(EQUIPMENT_TYPES), quantity: z.number().int().min(1).max(20), note: z.string().trim().max(300).default("") })).max(10).default([]), // the website form asks for the device (make/model/serial) instead
  flowRate: z.string().trim().max(40).default(""),
  existingDevice: z.string().trim().max(200).default(""),
  // The website form no longer has consent checkboxes (as the contact form): sending the form is the consent and
  // is recorded with its time; the privacy statement is linked from the form. Older clients may still send these.
  hcpConfirmed: z.boolean().default(false),
  healthDataConsent: z.boolean().default(true),
  notes: z.string().trim().min(5, "Describe your request in at least 5 characters").max(2000),
  organization: z.string().trim().max(200).default(""),
  /** Full name. firstName/lastName are still accepted from older forms. */
  name: z.string().trim().max(160).default(""),
  firstName: z.string().trim().max(80).default(""),
  lastName: z.string().trim().max(80).default(""),
  email: z.email("Enter a valid e-mail address").max(200),
  phone: z.string().trim().min(6, "Enter a phone number").max(40).regex(/^[+0-9 ()-]*$/),
  locale: z.string().max(10),
  privacyAck: z.boolean().default(true),
  website: z.string().max(500).optional().default(""),
  startedAt: z.number().int(),
}).superRefine((b, ctx) => {
  if (!b.name && !b.firstName && !b.lastName) ctx.addIssue({ code: "custom", path: ["name"], message: "Enter your name" });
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
    const name = b.name || [b.firstName, b.lastName].filter(Boolean).join(" ");
    if (b.website || Date.now() - b.startedAt < 5000) { res.status(201).json({ reference: null }); return; }
    checkTrip(b.travelFrom, b.travelTo);
    const locale = (await enabledLocales()).includes(b.locale) ? b.locale : "nl";
    const email = b.email.toLowerCase();
    const cov = await coverage(b.destinationCountry || null, b.destinationRegion || null);
    const daysAhead = Math.floor((Date.parse(b.travelFrom) - Date.now()) / DAY);
    const now = new Date();
    const h = await prisma.$transaction(async (tx) => {
      const travelTo = new Date(`${b.travelTo}T00:00:00Z`);
      const created = await tx.holidayRequest.create({
        data: {
          reference: await nextReference(tx, "HOL"), contactName: name, contactEmail: email, contactPhone: b.phone || null, status: "SUBMITTED",
          destinationCountry: b.destinationCountry || null, destinationCity: b.destinationCity,
          destinationAddress: { region: b.destinationRegion, accommodationName: b.accommodationName, street: b.street, postalCode: b.postalCode, phone: b.accommodationPhone, organization: b.organization },
          accommodationType: b.accommodationType, travelFrom: new Date(`${b.travelFrom}T00:00:00Z`), travelTo,
          arrivalTime: b.arrivalTime || null, departureTime: b.departureTime || null, isFlying: b.isFlying,
          equipment: { items: b.equipment, flowRate: b.flowRate }, existingDevice: b.existingDevice || null, hcpConfirmed: b.hcpConfirmed,
          notes: b.notes || null, healthDataConsentAt: now, privacyAckAt: now, locale, source: "website",
          retentionUntil: new Date(travelTo.getTime() + RETENTION_DAYS_AFTER_TRAVEL * DAY),
        },
      });
      await tx.holidayStatusHistory.create({ data: { requestId: created.id, toStatus: "SUBMITTED", note: "Received via website", isInternal: false } });
      if (!cov.covered) await tx.holidayStatusHistory.create({ data: { requestId: created.id, toStatus: "SUBMITTED", note: b.destinationCountry ? "Destination not in the standard delivery area: handle case by case" : "No destination given: ask the customer where they are staying and whether we deliver there", isInternal: true } });
      if (cov.leadTimeDays && daysAhead < cov.leadTimeDays) await tx.holidayStatusHistory.create({ data: { requestId: created.id, toStatus: "SUBMITTED", note: `Short notice: ${daysAhead} days before departure (lead time ${cov.leadTimeDays} days)`, isInternal: true } });
      return created;
    });
    await prisma.consentRecord.create({ data: { subjectKey: `holiday:${h.id}`, purpose: "NECESSARY", granted: true, policyVersion: "holiday-health-data-art9" } });
    await notifyHoliday(h, "holiday.received", "SUBMITTED", "", `holiday:${h.id}:received`);
    res.status(201).json({ reference: h.reference, covered: cov.covered, shortNotice: Boolean(cov.leadTimeDays && daysAhead < cov.leadTimeDays) });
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

/* ───── Admin: requests ─────
 * Works like service requests and breakdowns: a list, a detail page, and a status an admin sets freely, with an
 * optional note that can be e-mailed to the customer. Every change is kept in the status history. */

adminHolidayRouter.get(
  "/",
  requirePermission("holiday.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ status: z.string().max(30).optional() }), req);
    const where = {
      ...(f.status ? { status: f.status } : {}),
      ...(f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" as const } }, { destinationCity: { contains: f.q, mode: "insensitive" as const } }, ...contactSearch(f.q)] } : {}),
    };
    const [total, rows, counts] = await Promise.all([
      prisma.holidayRequest.count({ where }),
      prisma.holidayRequest.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
      prisma.holidayRequest.groupBy({ by: ["status"], _count: true }),
    ]);
    res.json({
      ...paged(rows.map((h) => ({
        id: h.id, reference: h.reference, status: h.status, contact: contactOf(h), travelFrom: h.travelFrom, travelTo: h.travelTo, createdAt: h.createdAt,
      })), total, f.page, f.pageSize),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
      statuses: HOLIDAY_STATUSES,
    });
  }),
);

async function loadRequest(id: string) {
  const h = await prisma.holidayRequest.findUnique({
    where: { id },
    include: { history: { orderBy: { createdAt: "desc" } } },
  });
  if (!h) throw notFound("Request");
  return h;
}

adminHolidayRouter.get(
  "/:id",
  requirePermission("holiday.view"),
  ah(async (req, res) => {
    const h = await loadRequest(uuidParam(req));
    const actors = await prisma.user.findMany({ where: { id: { in: [...new Set(h.history.map((x) => x.actorId).filter(Boolean))] as string[] } }, select: { id: true, name: true } });
    await audit(req, "holiday.view", "holiday", h.id); // contains health-related data (spec §32)
    const a = (h.destinationAddress ?? {}) as Record<string, string>;
    res.json({
      id: h.id, reference: h.reference, status: h.status, createdAt: h.createdAt, travelFrom: h.travelFrom, travelTo: h.travelTo,
      contact: contactOf(h), organization: a.organization || null, existingDevice: h.existingDevice, notes: h.notes,
      destination: { city: h.destinationCity, country: h.destinationCountry, street: a.street || null, postalCode: a.postalCode || null },
      statuses: HOLIDAY_STATUSES, canChange: can(req, "holiday.transition"),
      statusHistory: h.history.map((x) => {
        const u = actors.find((y) => y.id === x.actorId);
        return { id: x.id, fromStatus: x.fromStatus, toStatus: x.toStatus, note: x.note, notified: !x.isInternal, createdAt: x.createdAt, actor: u?.name ?? null };
      }),
    });
  }),
);

/** Sets the status, or adds a note. With notifyCustomer the sender gets the update by e-mail. */
adminHolidayRouter.post(
  "/:id/transition",
  requirePermission("holiday.transition"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({ to: z.enum(HOLIDAY_STATUSES), note: z.string().trim().max(2000).default(""), notifyCustomer: z.boolean().default(false) }), req);
    const h = await loadRequest(id);
    if (b.to === h.status && !b.note) throw badRequest("Choose another status or write a note");
    const actor = req.auth!.user.id;
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.holidayRequest.update({ where: { id }, data: { status: b.to } });
      await tx.holidayStatusHistory.create({ data: { requestId: id, fromStatus: h.status, toStatus: b.to, note: b.note || null, isInternal: !b.notifyCustomer, actorId: actor } });
    });
    await audit(req, "holiday.transition", "holiday", id, { from: h.status, to: b.to, notified: b.notifyCustomer });
    if (b.notifyCustomer) await notifyHoliday(h, "holiday.update", b.to, b.note, `holiday:${id}:${b.to}:${now.getTime()}`);
    res.json({ ok: true });
  }),
);
