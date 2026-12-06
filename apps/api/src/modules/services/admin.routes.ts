// Admin: service requests and breakdowns (spec §10–11).
import { Router, type Request } from "express";
import { z } from "zod";
import { SERVICE_STATUSES } from "@fermeditech/shared";
import { contactOf, contactSearch } from "../../core/contact.js";
import { prisma } from "../../core/db.js";
import { ah, badRequest, conflict, forbidden, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, can } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import {
  assignedFilter, CLOSED_STATUSES, createServiceRequest, notifyReceived, notifyUpdate, perm,
  SERVICE_TYPES, technicianScope,
} from "./service.js";

export const adminServiceRouter = Router();

/** Types the signed-in user may see (service requests and breakdowns are separate permissions). */
function visibleTypes(req: Request) {
  const types: string[] = [];
  if (can(req, "service_requests.view")) types.push("MAINTENANCE", "REPAIR", "INSTALLATION", "INSPECTION");
  if (can(req, "breakdowns.view")) types.push("BREAKDOWN");
  if (!types.length) throw forbidden("Missing permission: service_requests.view");
  return types;
}

async function loadForAdmin(req: Request, id: string, action = "view") {
  const sr = await prisma.serviceRequest.findUnique({ where: { id } });
  if (!sr) throw notFound("Request");
  assertCan(req, perm(sr.type, action));
  const tech = await technicianScope(req);
  if (tech && !(await prisma.technicianAssignment.findFirst({ where: { serviceRequestId: id, technicianId: tech, unassignedAt: null } }))) throw notFound("Request");
  return sr;
}


adminServiceRouter.get(
  "/",
  ah(async (req, res) => {
    const types = visibleTypes(req);
    const f = parseQuery(pagination.extend({
      type: z.enum(SERVICE_TYPES).optional(),
      group: z.enum(["service", "breakdown"]).optional(),
      status: z.string().max(30).optional(),
      state: z.enum(["open", "closed", "all"]).default("open"),
      priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
    }), req);
    const tech = await technicianScope(req);
    const allowed = types.filter((t) => (!f.type || t === f.type) && (!f.group || (f.group === "breakdown") === (t === "BREAKDOWN")));
    // Every filter except the type: the per-type counts on the tabs use it too.
    const rest = [
      assignedFilter(tech),
      f.status ? { status: f.status } : f.state === "open" ? { status: { notIn: CLOSED_STATUSES } } : f.state === "closed" ? { status: { in: CLOSED_STATUSES } } : {},
      f.priority ? { priority: f.priority } : {},
      f.q ? { OR: [
        { reference: { contains: f.q, mode: "insensitive" as const } }, { serialNumber: { contains: f.q, mode: "insensitive" as const } },
        { modelName: { contains: f.q, mode: "insensitive" as const } }, ...contactSearch(f.q),
        { issueDescription: { contains: f.q, mode: "insensitive" as const } },
      ] } : {},
    ];
    const where = { AND: [{ type: { in: allowed as never[] } }, ...rest] };
    const [total, rows, counts, byType] = await Promise.all([
      prisma.serviceRequest.count({ where }),
      prisma.serviceRequest.findMany({
        where, skip: (f.page - 1) * f.pageSize, take: f.pageSize,
        // Breakdowns and urgent work first, then oldest first (a queue).
        orderBy: { createdAt: "desc" }, // newest first, as in the Contact list
      }),
      prisma.serviceRequest.groupBy({ by: ["status"], _count: true, where: { AND: [{ type: { in: allowed as never[] } }, assignedFilter(tech)] } }),
      prisma.serviceRequest.groupBy({ by: ["type"], _count: true, where: { AND: [{ type: { in: types as never[] } }, ...rest] } }),
    ]);
    res.json({
      ...paged(rows.map((r) => ({
        id: r.id, reference: r.reference, type: r.type, status: r.status, priority: r.priority, createdAt: r.createdAt, respondedAt: r.respondedAt,
        device: [r.manufacturerName, r.modelName].filter(Boolean).join(" ") || null, serialNumber: r.serialNumber,
        city: (r.serviceLocation as Record<string, string> | null)?.city ?? null, contact: contactOf(r),
      })), total, f.page, f.pageSize),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
      typeCounts: Object.fromEntries(byType.map((c) => [c.type, c._count])),
      statuses: SERVICE_STATUSES, // for the status filter on the list
      scope: tech ? "assigned" : "all",
    });
  }),
);

/** An admin creates a request (e.g. from a phone call). */
adminServiceRouter.post(
  "/",
  ah(async (req, res) => {
    const b = parseBody(z.object({
      type: z.enum(SERVICE_TYPES),
      name: z.string().trim().min(1, "Enter the name").max(160),
      email: z.email("Enter a valid e-mail address").max(200),
      locale: z.enum(["nl", "en"]).default("nl"),
      manufacturerName: z.string().trim().max(120).default(""), modelName: z.string().trim().max(160).default(""), serialNumber: z.string().trim().max(80).default(""),
      issueDescription: z.string().trim().min(3).max(3000),
      street: z.string().trim().max(160).default(""), postalCode: z.string().trim().max(12).default(""), city: z.string().trim().max(80).default(""),
      phone: z.string().trim().max(40).default(""),
      preferredDate: z.union([z.literal(""), z.iso.date()]).default(""),
      priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
      notifyCustomer: z.boolean().default(true),
    }), req);
    assertCan(req, perm(b.type, "create"));
    const sr = await prisma.$transaction((tx) => createServiceRequest(tx, {
      type: b.type, contactName: b.name, contactEmail: b.email.toLowerCase(), contactPhone: b.phone || null,
      manufacturerName: b.manufacturerName || null, modelName: b.modelName || null, serialNumber: b.serialNumber || null,
      issueDescription: b.issueDescription,
      serviceLocation: { name: b.name, street: b.street, postalCode: b.postalCode, city: b.city, phone: b.phone },
      preferredDate: b.preferredDate ? new Date(b.preferredDate) : null, locale: b.locale, priority: b.priority, actorId: req.auth!.user.id, source: "phone / admin",
    }));
    await audit(req, "service.create", "service_request", sr.id);
    if (b.notifyCustomer) await notifyReceived(sr);
    res.status(201).json({ id: sr.id, reference: sr.reference });
  }),
);

adminServiceRouter.get(
  "/:id",
  ah(async (req, res) => {
    const sr = await loadForAdmin(req, uuidParam(req));
    const full = await prisma.serviceRequest.findUniqueOrThrow({
      where: { id: sr.id },
      include: {
        statusHistory: { orderBy: { createdAt: "desc" } },
      },
    });
    const actorIds = [...new Set(full.statusHistory.map((h) => h.actorId).filter(Boolean))] as string[];
    const actors = await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } });
    await audit(req, "service.view", "service_request", sr.id);
    res.json({
      id: full.id, reference: full.reference, type: full.type, status: full.status, priority: full.priority,
      createdAt: full.createdAt, preferredDate: full.preferredDate, issueDescription: full.issueDescription,
      manufacturerName: full.manufacturerName, modelName: full.modelName, serialNumber: full.serialNumber,
      serviceLocation: full.serviceLocation, contact: contactOf(full),
      statuses: SERVICE_STATUSES,
      canChange: can(req, perm(sr.type, "transition")),
      statusHistory: full.statusHistory.map((h) => {
        const a = actors.find((x) => x.id === h.actorId);
        return { id: h.id, fromStatus: h.fromStatus, toStatus: h.toStatus, note: h.note, notified: !h.isInternal, createdAt: h.createdAt, actor: a?.name ?? null };
      }),
    });
  }),
);

/**
 * Sets the status. The admin may add a note; with notifyCustomer the sender gets the note by e-mail,
 * otherwise it stays internal. Every change is kept in the status history.
 */
adminServiceRouter.post(
  "/:id/transition",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({
      to: z.enum(SERVICE_STATUSES),
      note: z.string().trim().max(2000).default(""),
      notifyCustomer: z.boolean().default(false),
    }), req);
    const sr = await loadForAdmin(req, id, "transition");
    if (b.to === sr.status && !b.note) throw badRequest("Choose another status or write a note");
    const actor = req.auth!.user.id;
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.serviceRequest.update({
        where: { id },
        data: {
          status: b.to,
          ...(sr.status === "SUBMITTED" && b.to !== "SUBMITTED" && !sr.respondedAt ? { respondedAt: now } : {}),
          ...(b.to === "COMPLETED" ? { resolvedAt: now } : ["SUBMITTED", "UNDER_REVIEW", "SCHEDULED", "IN_PROGRESS"].includes(b.to) ? { resolvedAt: null } : {}),
        },
      });
      await tx.serviceStatusHistory.create({ data: { serviceRequestId: id, fromStatus: sr.status, toStatus: b.to, note: b.note || null, isInternal: !b.notifyCustomer, actorId: actor } });
    });
    await audit(req, "service.transition", "service_request", id, { from: sr.status, to: b.to, notified: b.notifyCustomer });
    if (b.notifyCustomer) await notifyUpdate(sr, b.to, b.note, `service:${id}:${b.to}:${now.getTime()}`);
    res.json({ ok: true });
  }),
);

const cents = z.number().int().min(0).max(100_000_000);
adminServiceRouter.put(
  "/:id",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const sr = await loadForAdmin(req, id, "edit");
    const b = parseBody(z.object({
      priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]),
      issueDescription: z.string().trim().min(3).max(3000),
      preferredDate: z.union([z.literal(""), z.iso.date()]).default(""),
      workPerformed: z.string().trim().max(5000).default(""),
      partsRequired: z.array(z.object({ name: z.string().trim().min(1).max(160), quantity: z.number().int().min(1).max(999), partNumber: z.string().trim().max(80).default("") })).max(50).default([]),
      checklist: z.array(z.object({ item: z.string().trim().min(1).max(200), done: z.boolean(), note: z.string().trim().max(300).default("") })).max(60).default([]),
      costs: z.array(z.object({ description: z.string().trim().min(1).max(200), amountCents: cents })).max(50).default([]),
      nextMaintenanceAt: z.union([z.literal(""), z.iso.date()]).default(""),
      requiresReplacement: z.boolean().default(false),
    }), req);
    if (CLOSED_STATUSES.includes(sr.status) && sr.status !== "COMPLETED" && sr.status !== "RESOLVED") throw conflict("Closed requests cannot be changed. Set it to an open status first.");
    await prisma.serviceRequest.update({
      where: { id },
      data: {
        priority: b.priority, issueDescription: b.issueDescription, preferredDate: b.preferredDate ? new Date(b.preferredDate) : null,
        workPerformed: b.workPerformed || null, partsRequired: b.partsRequired, checklist: b.checklist, costs: b.costs,
        nextMaintenanceAt: b.nextMaintenanceAt ? new Date(b.nextMaintenanceAt) : null, requiresReplacement: b.requiresReplacement,
      },
    });
    await audit(req, "service.update", "service_request", id);
    res.json({ ok: true });
  }),
);
