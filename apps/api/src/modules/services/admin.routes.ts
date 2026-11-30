// Admin: service requests and breakdowns (spec §10–11) and technicians.
import { Router, type Request } from "express";
import { z } from "zod";
import { canTransition, transitionPermission, WORKFLOWS } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, AppError, badRequest, conflict, forbidden, isReservationOverlap, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, can, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import {
  assignedFilter, CLOSED_STATUSES, createServiceRequest, DONE_STATUS, notifyAppointment, notifyReceived, notifyUpdate, perm,
  releaseReplacements, SERVICE_TYPES, syncDevice, technicianScope, workflowFor,
} from "./service.js";

export const adminServiceRouter = Router();
export const adminTechniciansRouter = Router();

/** Types the signed-in user may see (service requests and breakdowns are separate permissions). */
function visibleTypes(req: Request) {
  const types: string[] = [];
  if (can(req, "service_requests.view")) types.push("MAINTENANCE", "REPAIR", "INSTALLATION", "INSPECTION");
  if (can(req, "breakdowns.view")) types.push("BREAKDOWN");
  if (!types.length) throw forbidden("Missing permission: service_requests.view");
  return types;
}

async function loadForStaff(req: Request, id: string, action = "view") {
  const sr = await prisma.serviceRequest.findUnique({ where: { id } });
  if (!sr) throw notFound("Request");
  assertCan(req, perm(sr.type, action));
  const tech = await technicianScope(req);
  if (tech && !(await prisma.technicianAssignment.findFirst({ where: { serviceRequestId: id, technicianId: tech, unassignedAt: null } }))) throw notFound("Request");
  return sr;
}

const userName = (u: { firstName: string; lastName: string } | null | undefined) => (u ? `${u.firstName} ${u.lastName}` : null);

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
      technician: z.union([z.enum(["me", "none"]), z.uuid()]).optional(),
    }), req);
    const tech = await technicianScope(req);
    const meTech = f.technician === "me" ? (await prisma.technician.findUnique({ where: { userId: req.auth!.user.id } }))?.id ?? "00000000-0000-0000-0000-000000000000" : null;
    const allowed = types.filter((t) => (!f.type || t === f.type) && (!f.group || (f.group === "breakdown") === (t === "BREAKDOWN")));
    const where = {
      AND: [
        { type: { in: allowed as never[] } },
        assignedFilter(tech),
        f.status ? { status: f.status } : f.state === "open" ? { status: { notIn: CLOSED_STATUSES } } : f.state === "closed" ? { status: { in: CLOSED_STATUSES } } : {},
        f.priority ? { priority: f.priority } : {},
        f.technician === "none" ? { assignments: { none: { unassignedAt: null } } } : f.technician ? { assignments: { some: { technicianId: meTech ?? f.technician, unassignedAt: null } } } : {},
        f.q ? { OR: [
          { reference: { contains: f.q, mode: "insensitive" as const } }, { serialNumber: { contains: f.q, mode: "insensitive" as const } },
          { modelName: { contains: f.q, mode: "insensitive" as const } }, { customer: { name: { contains: f.q, mode: "insensitive" as const } } },
          { customer: { email: { contains: f.q, mode: "insensitive" as const } } }, { issueDescription: { contains: f.q, mode: "insensitive" as const } },
        ] } : {},
      ],
    };
    const [total, rows, counts] = await Promise.all([
      prisma.serviceRequest.count({ where }),
      prisma.serviceRequest.findMany({
        where, skip: (f.page - 1) * f.pageSize, take: f.pageSize,
        // Breakdowns and urgent work first, then oldest first (a queue).
        orderBy: f.state === "open" ? [{ priority: "desc" }, { createdAt: "asc" }] : [{ createdAt: "desc" }],
        include: {
          customer: { select: { id: true, name: true, email: true } },
          assignments: { where: { unassignedAt: null }, include: { technician: { include: { user: { select: { firstName: true, lastName: true } } } } } },
          appointments: { where: { status: { in: ["PLANNED", "CONFIRMED"] }, startsAt: { gte: new Date(Date.now() - 86_400_000) } }, orderBy: { startsAt: "asc" }, take: 1 },
        },
      }),
      prisma.serviceRequest.groupBy({ by: ["status"], _count: true, where: { AND: [{ type: { in: allowed as never[] } }, assignedFilter(tech)] } }),
    ]);
    res.json({
      ...paged(rows.map((r) => ({
        id: r.id, reference: r.reference, type: r.type, status: r.status, priority: r.priority, createdAt: r.createdAt, respondedAt: r.respondedAt,
        device: [r.manufacturerName, r.modelName].filter(Boolean).join(" ") || null, serialNumber: r.serialNumber,
        city: (r.serviceLocation as Record<string, string> | null)?.city ?? null, customer: r.customer,
        technicians: r.assignments.map((a) => userName(a.technician.user)), nextAppointment: r.appointments[0]?.startsAt ?? null,
      })), total, f.page, f.pageSize),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
      scope: tech ? "assigned" : "all",
    });
  }),
);

/** Staff creates a request (e.g. from a phone call). */
adminServiceRouter.post(
  "/",
  ah(async (req, res) => {
    const b = parseBody(z.object({
      type: z.enum(SERVICE_TYPES),
      customerId: z.uuid(),
      deviceId: z.uuid().nullable().default(null),
      manufacturerName: z.string().trim().max(120).default(""), modelName: z.string().trim().max(160).default(""), serialNumber: z.string().trim().max(80).default(""),
      issueDescription: z.string().trim().min(3).max(3000),
      street: z.string().trim().max(160).default(""), postalCode: z.string().trim().max(12).default(""), city: z.string().trim().max(80).default(""),
      phone: z.string().trim().max(40).default(""),
      preferredDate: z.union([z.literal(""), z.iso.date()]).default(""),
      priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
      notifyCustomer: z.boolean().default(true),
    }), req);
    assertCan(req, perm(b.type, "create"));
    const customer = await prisma.customer.findUnique({ where: { id: b.customerId } });
    if (!customer) throw badRequest("Unknown customer");
    const device = b.deviceId ? await prisma.device.findFirst({ where: { id: b.deviceId, customerId: b.customerId } }) : null;
    if (b.deviceId && !device) throw badRequest("This device does not belong to the customer");
    const sr = await prisma.$transaction((tx) => createServiceRequest(tx, {
      type: b.type, customerId: customer.id, deviceId: device?.id ?? null,
      manufacturerName: device?.manufacturerName ?? (b.manufacturerName || null), modelName: device?.modelName ?? (b.modelName || null), serialNumber: device?.serialNumber ?? (b.serialNumber || null),
      issueDescription: b.issueDescription,
      serviceLocation: { name: customer.name, street: b.street || customer.street || "", postalCode: b.postalCode || customer.postalCode || "", city: b.city || customer.city || "", phone: b.phone || customer.phone || "" },
      preferredDate: b.preferredDate ? new Date(b.preferredDate) : null, locale: customer.preferredLocale, priority: b.priority, actorId: req.auth!.user.id, source: "phone / staff",
    }));
    await audit(req, "service.create", "service_request", sr.id);
    if (b.notifyCustomer) await notifyReceived(sr);
    res.status(201).json({ id: sr.id, reference: sr.reference });
  }),
);

adminServiceRouter.get(
  "/:id",
  ah(async (req, res) => {
    const sr = await loadForStaff(req, uuidParam(req));
    const [full, technicians] = await Promise.all([
      prisma.serviceRequest.findUniqueOrThrow({
        where: { id: sr.id },
        include: {
          customer: { select: { id: true, name: true, email: true, phone: true, userId: true } },
          device: { select: { id: true, reference: true, manufacturerName: true, modelName: true, serialNumber: true, maintenanceStatus: true, nextMaintenanceAt: true, maintenanceIntervalMonths: true, organization: { select: { id: true, name: true } } } },
          statusHistory: { orderBy: { createdAt: "desc" } },
          assignments: { orderBy: { assignedAt: "desc" }, include: { technician: { include: { user: { select: { firstName: true, lastName: true, phone: true } } } } } },
          appointments: { orderBy: { startsAt: "asc" } },
        },
      }),
      prisma.technician.findMany({ where: { isActive: true }, include: { user: { select: { firstName: true, lastName: true } } } }),
    ]);
    const reservations = await prisma.equipmentReservation.findMany({ where: { sourceType: "SERVICE_REPLACEMENT", sourceId: sr.id }, include: { unit: { include: { product: { select: { translations: { where: { locale: "nl" }, select: { name: true } } } } } } } });
    const actorIds = [...new Set(full.statusHistory.map((h) => h.actorId).filter(Boolean))] as string[];
    const actors = await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, firstName: true, lastName: true, type: true } });
    const wf = workflowFor(sr.type);
    const next = ((WORKFLOWS[wf].transitions as Record<string, readonly string[]>)[sr.status] ?? []).filter((to) => can(req, perm(sr.type, transitionPermission(wf, to))));
    await audit(req, "service.view", "service_request", sr.id);
    res.json({
      ...full,
      workflow: wf,
      next,
      can: { edit: can(req, perm(sr.type, "edit")), assign: can(req, perm(sr.type, "assign")), approve: can(req, perm(sr.type, "approve")) },
      statusHistory: full.statusHistory.map((h) => { const a = actors.find((x) => x.id === h.actorId); return { ...h, actor: a ? `${a.firstName} ${a.lastName}${a.type === "CUSTOMER" ? " (customer)" : ""}` : "System" }; }),
      assignments: full.assignments.map((a) => ({ id: a.id, technicianId: a.technicianId, name: userName(a.technician.user), phone: a.technician.user.phone, assignedAt: a.assignedAt, unassignedAt: a.unassignedAt })),
      technicians: technicians.map((t) => ({ id: t.id, name: userName(t.user), region: t.region })),
      reservations: reservations.map((r) => ({ id: r.id, unitId: r.unitId, serialNumber: r.unit.serialNumber, product: r.unit.product.translations[0]?.name ?? "", startsAt: r.startsAt, endsAt: r.endsAt, releasedAt: r.releasedAt })),
    });
  }),
);

adminServiceRouter.post(
  "/:id/transition",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({
      to: z.string().max(30),
      note: z.string().trim().max(2000).default(""),
      notifyCustomer: z.boolean().default(false),
      unitId: z.uuid().optional(),
      replacementUntil: z.iso.date().optional(),
    }), req);
    const sr = await loadForStaff(req, id);
    const wf = workflowFor(sr.type);
    assertCan(req, perm(sr.type, transitionPermission(wf, b.to)));
    if (!canTransition(wf, sr.status, b.to)) throw conflict(`A request cannot move from ${sr.status} to ${b.to}`);
    const activeAssignments = await prisma.technicianAssignment.count({ where: { serviceRequestId: id, unassignedAt: null } });
    if (["TECHNICIAN_ASSIGNED", "DISPATCHED"].includes(b.to) && !activeAssignments) throw badRequest("Assign a technician first");
    if (b.to === "SCHEDULED" && !(await prisma.appointment.count({ where: { serviceRequestId: id, status: { in: ["PLANNED", "CONFIRMED"] } } }))) throw badRequest("Plan an appointment first");
    if (b.to === DONE_STATUS[wf] && !sr.workPerformed?.trim()) throw badRequest("Fill in the work performed before completing the request");
    if (["CANCELLED", "ESCALATED", "REOPENED"].includes(b.to) && !b.note) throw badRequest("Add a note explaining why");
    if (b.to === "REPLACEMENT_ALLOCATED" && (!b.unitId || !b.replacementUntil)) throw badRequest("Choose a replacement unit and until when it is needed");
    const actor = req.auth!.user.id;
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      if (b.to === "REPLACEMENT_ALLOCATED") {
        const unit = await tx.inventoryUnit.findUnique({ where: { id: b.unitId! } });
        if (!unit || unit.condition !== "AVAILABLE") throw conflict("This unit is not available");
        const ends = new Date(`${b.replacementUntil}T23:59:59Z`);
        if (ends <= now) throw badRequest("The end date must be in the future");
        await tx.equipmentReservation.create({ data: { unitId: unit.id, startsAt: now, endsAt: ends, sourceType: "SERVICE_REPLACEMENT", sourceId: id } });
        await tx.stockMovement.create({ data: { unitId: unit.id, type: "RESERVATION", reference: sr.reference, actorId: actor } });
      }
      await tx.serviceRequest.update({
        where: { id },
        data: {
          status: b.to,
          ...(sr.status === "SUBMITTED" && !sr.respondedAt ? { respondedAt: now } : {}),
          ...(b.to === DONE_STATUS[wf] ? { resolvedAt: now } : {}),
          ...(b.to === "COMPLETED" ? { qualityApprovedBy: actor, qualityApprovedAt: now } : {}),
          ...(b.to === "REOPENED" ? { resolvedAt: null, qualityApprovedBy: null, qualityApprovedAt: null } : {}),
        },
      });
      await tx.serviceStatusHistory.create({ data: { serviceRequestId: id, fromStatus: sr.status, toStatus: b.to, note: b.note || null, isInternal: !b.notifyCustomer, actorId: actor } });
      if (b.to === "CANCELLED") await tx.appointment.updateMany({ where: { serviceRequestId: id, status: { in: ["PLANNED", "CONFIRMED"] } }, data: { status: "CANCELLED" } });
      if (b.to === "CLOSED" || b.to === "CANCELLED") await releaseReplacements(tx, id, sr.reference, actor);
      await syncDevice(tx, sr, b.to, actor);
    }).catch((e) => {
      if (isReservationOverlap(e)) throw conflict("This unit is already reserved in that period");
      throw e;
    });
    await audit(req, "service.transition", "service_request", id, { from: sr.status, to: b.to });
    if (b.notifyCustomer) await notifyUpdate(sr, b.to, b.note, `service:${id}:${b.to}:${now.getTime()}`);
    res.json({ ok: true });
  }),
);

const cents = z.number().int().min(0).max(100_000_000);
adminServiceRouter.put(
  "/:id",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const sr = await loadForStaff(req, id, "edit");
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
      deviceId: z.uuid().nullable().default(null),
    }), req);
    if (b.deviceId && !(await prisma.device.findFirst({ where: { id: b.deviceId, customerId: sr.customerId } }))) throw badRequest("This device does not belong to the customer");
    if (CLOSED_STATUSES.includes(sr.status) && sr.status !== "COMPLETED" && sr.status !== "RESOLVED") throw conflict("Closed requests cannot be changed. Reopen it first.");
    await prisma.serviceRequest.update({
      where: { id },
      data: {
        priority: b.priority, issueDescription: b.issueDescription, preferredDate: b.preferredDate ? new Date(b.preferredDate) : null,
        workPerformed: b.workPerformed || null, partsRequired: b.partsRequired, checklist: b.checklist, costs: b.costs,
        nextMaintenanceAt: b.nextMaintenanceAt ? new Date(b.nextMaintenanceAt) : null, requiresReplacement: b.requiresReplacement, deviceId: b.deviceId,
      },
    });
    await audit(req, "service.update", "service_request", id);
    res.json({ ok: true });
  }),
);

adminServiceRouter.post(
  "/:id/notes",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const sr = await loadForStaff(req, id, "edit");
    const b = parseBody(z.object({ note: z.string().trim().min(1).max(2000), notifyCustomer: z.boolean().default(false) }), req);
    await prisma.serviceStatusHistory.create({ data: { serviceRequestId: id, fromStatus: sr.status, toStatus: sr.status, note: b.note, isInternal: !b.notifyCustomer, actorId: req.auth!.user.id } });
    if (b.notifyCustomer) await notifyUpdate(sr, sr.status, b.note, `service:${id}:note:${Date.now()}`);
    await audit(req, "service.note", "service_request", id, { notifyCustomer: b.notifyCustomer });
    res.status(201).json({ ok: true });
  }),
);

adminServiceRouter.post(
  "/:id/assign",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const sr = await loadForStaff(req, id, "assign");
    const { technicianId } = parseBody(z.object({ technicianId: z.uuid() }), req);
    const t = await prisma.technician.findFirst({ where: { id: technicianId, isActive: true } });
    if (!t) throw badRequest("Unknown technician");
    if (await prisma.technicianAssignment.findFirst({ where: { serviceRequestId: id, technicianId, unassignedAt: null } })) throw conflict("Already assigned");
    await prisma.technicianAssignment.create({ data: { serviceRequestId: id, technicianId, assignedBy: req.auth!.user.id } });
    await prisma.notification.create({ data: { userId: t.userId, kind: "service.assigned", payload: { serviceRequestId: id, reference: sr.reference } } });
    await audit(req, "service.assign", "service_request", id, { technicianId });
    res.status(201).json({ ok: true });
  }),
);

adminServiceRouter.delete(
  "/:id/assign/:technicianId",
  ah(async (req, res) => {
    const id = uuidParam(req);
    await loadForStaff(req, id, "assign");
    const technicianId = uuidParam(req, "technicianId");
    const r = await prisma.technicianAssignment.updateMany({ where: { serviceRequestId: id, technicianId, unassignedAt: null }, data: { unassignedAt: new Date() } });
    if (!r.count) throw notFound("Assignment");
    await audit(req, "service.unassign", "service_request", id, { technicianId });
    res.status(204).end();
  }),
);

adminServiceRouter.post(
  "/:id/appointments",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const sr = await loadForStaff(req, id, "edit");
    const b = parseBody(z.object({ startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }), notes: z.string().trim().max(1000).default(""), notifyCustomer: z.boolean().default(true), markScheduled: z.boolean().default(true) }), req);
    const startsAt = new Date(b.startsAt);
    const endsAt = new Date(b.endsAt);
    if (endsAt <= startsAt) throw badRequest("The end must be after the start");
    if (startsAt.getTime() < Date.now() - 3600_000) throw badRequest("The appointment cannot be in the past");
    if (CLOSED_STATUSES.includes(sr.status)) throw conflict("This request is closed");
    const wf = workflowFor(sr.type);
    const schedule = b.markScheduled && canTransition(wf, sr.status, "SCHEDULED") && can(req, perm(sr.type, "transition"));
    const actor = req.auth!.user.id;
    const appt = await prisma.$transaction(async (tx) => {
      // Rescheduling: the earlier open appointment is replaced.
      await tx.appointment.updateMany({ where: { serviceRequestId: id, status: { in: ["PLANNED", "CONFIRMED"] } }, data: { status: "RESCHEDULED" } });
      const a = await tx.appointment.create({ data: { serviceRequestId: id, startsAt, endsAt, notes: b.notes || null } });
      if (schedule) {
        await tx.serviceRequest.update({ where: { id }, data: { status: "SCHEDULED", ...(!sr.respondedAt ? { respondedAt: new Date() } : {}) } });
        await tx.serviceStatusHistory.create({ data: { serviceRequestId: id, fromStatus: sr.status, toStatus: "SCHEDULED", note: null, isInternal: !b.notifyCustomer, actorId: actor } });
      }
      return a;
    });
    await audit(req, "service.appointment", "service_request", id, { startsAt, endsAt });
    if (b.notifyCustomer) await notifyAppointment(sr, startsAt, endsAt, b.notes, `service:${id}:appt:${appt.id}`);
    res.status(201).json({ id: appt.id, scheduled: schedule });
  }),
);

adminServiceRouter.put(
  "/:id/appointments/:appointmentId",
  ah(async (req, res) => {
    const id = uuidParam(req);
    await loadForStaff(req, id, "edit");
    const appointmentId = uuidParam(req, "appointmentId");
    const { status } = parseBody(z.object({ status: z.enum(["PLANNED", "CONFIRMED", "DONE", "CANCELLED"]) }), req);
    const r = await prisma.appointment.updateMany({ where: { id: appointmentId, serviceRequestId: id }, data: { status } });
    if (!r.count) throw notFound("Appointment");
    await audit(req, "service.appointment_status", "service_request", id, { appointmentId, status });
    res.json({ ok: true });
  }),
);

/** Units that can be lent as a replacement: available rental/spare stock, optionally of the same product. */
adminServiceRouter.get(
  "/:id/replacement-units",
  ah(async (req, res) => {
    const sr = await loadForStaff(req, uuidParam(req));
    const productId = sr.deviceId ? (await prisma.device.findUnique({ where: { id: sr.deviceId } }))?.productId : null;
    const units = await prisma.inventoryUnit.findMany({
      where: { condition: "AVAILABLE", purpose: { in: ["RENTAL", "SPARE", "LOAN"] }, reservations: { none: { releasedAt: null, endsAt: { gt: new Date() } } } },
      include: { product: { select: { id: true, translations: { where: { locale: "nl" }, select: { name: true } } } }, warehouse: { select: { name: true } } },
      take: 100,
    });
    res.json({
      items: units
        .map((u) => ({ id: u.id, serialNumber: u.serialNumber, product: u.product.translations[0]?.name ?? "", warehouse: u.warehouse?.name ?? null, sameModel: u.productId === productId }))
        .sort((a, b) => Number(b.sameModel) - Number(a.sameModel)),
    });
  }),
);

/* ───── Technicians ───── */

adminTechniciansRouter.get(
  "/",
  requirePermission("technicians.view"),
  ah(async (_req, res) => {
    const [techs, staff] = await Promise.all([
      prisma.technician.findMany({ include: { user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, isActive: true } }, _count: { select: { assignments: { where: { unassignedAt: null, serviceRequest: { status: { notIn: CLOSED_STATUSES } } } } } } }, orderBy: { user: { firstName: "asc" } } }),
      prisma.user.findMany({ where: { type: "STAFF", isActive: true, deletedAt: null, technician: null }, select: { id: true, firstName: true, lastName: true, email: true }, orderBy: { firstName: "asc" } }),
    ]);
    res.json({
      items: techs.map((t) => ({ id: t.id, userId: t.userId, name: userName(t.user), email: t.user.email, phone: t.user.phone, region: t.region, skills: (t.skills as string[] | null) ?? [], isActive: t.isActive && t.user.isActive, openJobs: t._count.assignments })),
      eligibleStaff: staff,
    });
  }),
);

const techInput = z.object({ region: z.string().trim().max(120).default(""), skills: z.array(z.string().trim().min(1).max(80)).max(30).default([]), isActive: z.boolean().default(true) });

adminTechniciansRouter.post(
  "/",
  requirePermission("technicians.create"),
  ah(async (req, res) => {
    const b = parseBody(techInput.extend({ userId: z.uuid() }), req);
    const user = await prisma.user.findFirst({ where: { id: b.userId, type: "STAFF", isActive: true, deletedAt: null } });
    if (!user) throw badRequest("Choose an active staff member");
    const t = await prisma.technician.create({ data: { userId: user.id, region: b.region || null, skills: b.skills, isActive: b.isActive } }).catch((e) => {
      if ((e as { code?: string }).code === "P2002") throw new AppError(409, "CONFLICT", "This person is already a technician");
      throw e;
    });
    await audit(req, "technician.create", "technician", t.id);
    res.status(201).json({ id: t.id });
  }),
);

adminTechniciansRouter.put(
  "/:id",
  requirePermission("technicians.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(techInput, req);
    const r = await prisma.technician.updateMany({ where: { id }, data: { region: b.region || null, skills: b.skills, isActive: b.isActive } });
    if (!r.count) throw notFound("Technician");
    await audit(req, "technician.update", "technician", id, b);
    res.json({ ok: true });
  }),
);

