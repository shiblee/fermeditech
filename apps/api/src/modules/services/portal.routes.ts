// Portal: the customer's service requests. Only customer-visible history is returned; staff names are hidden.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { audit } from "../../core/audit.js";
import { deviceVisibility, portalScope, type PortalScope } from "../devices/service.js";
import { createServiceRequest, notifyReceived, SERVICE_TYPES } from "./service.js";

export const portalServiceRouter = Router();

/** Requests the customer placed, plus requests on devices they can see (e.g. their organization's). */
function visibility(s: PortalScope) {
  return {
    OR: [
      ...(s.customerId ? [{ customerId: s.customerId }] : []),
      { device: deviceVisibility(s) },
    ],
  };
}

portalServiceRouter.get(
  "/",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    const f = parseQuery(pagination.extend({ open: z.enum(["1"]).optional() }), req);
    const where = { AND: [visibility(s), ...(f.open ? [{ status: { notIn: ["COMPLETED", "CLOSED", "CANCELLED", "RESOLVED"] } }] : [])] };
    const [total, items] = await Promise.all([
      prisma.serviceRequest.count({ where }),
      prisma.serviceRequest.findMany({
        where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize,
        select: { id: true, reference: true, type: true, status: true, createdAt: true, manufacturerName: true, modelName: true, serialNumber: true, device: { select: { id: true, manufacturerName: true, modelName: true, serialNumber: true } }, appointments: { where: { status: { in: ["PLANNED", "CONFIRMED"] }, startsAt: { gte: new Date() } }, orderBy: { startsAt: "asc" }, take: 1, select: { startsAt: true, endsAt: true } } },
      }),
    ]);
    res.json(paged(items.map(({ appointments, ...r }) => ({ ...r, nextAppointment: appointments[0] ?? null })), total, f.page, f.pageSize));
  }),
);

portalServiceRouter.post(
  "/",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    if (!s.customerId) throw conflict("Your account is not linked to a customer record yet");
    const b = parseBody(z.object({
      type: z.enum(SERVICE_TYPES),
      deviceId: z.uuid().nullable().default(null),
      manufacturerName: z.string().trim().max(120).default(""),
      modelName: z.string().trim().max(160).default(""),
      serialNumber: z.string().trim().max(80).default(""),
      issueDescription: z.string().trim().min(5, "Describe the problem or the work needed").max(3000),
      preferredDate: z.union([z.literal(""), z.iso.date()]).default(""),
      phone: z.string().trim().min(6, "Enter a phone number so the technician can reach you").max(40).regex(/^[+0-9 ()-]*$/),
      street: z.string().trim().min(1, "Enter the address where the device is").max(160),
      postalCode: z.string().trim().min(4).max(12),
      city: z.string().trim().min(1).max(80),
    }), req);
    const device = b.deviceId ? await prisma.device.findFirst({ where: { AND: [{ id: b.deviceId }, deviceVisibility(s)] }, include: { location: true } }) : null;
    if (b.deviceId && !device) throw notFound("Device");
    const user = req.auth!.user;
    const sr = await prisma.$transaction((tx) => createServiceRequest(tx, {
      type: b.type, customerId: s.customerId!, deviceId: device?.id ?? null,
      manufacturerName: device?.manufacturerName ?? (b.manufacturerName || null), modelName: device?.modelName ?? (b.modelName || null), serialNumber: device?.serialNumber ?? (b.serialNumber || null),
      issueDescription: b.issueDescription,
      serviceLocation: { name: `${user.firstName} ${user.lastName}`, street: b.street, postalCode: b.postalCode, city: b.city, phone: b.phone },
      preferredDate: b.type === "BREAKDOWN" || !b.preferredDate ? null : new Date(b.preferredDate),
      locale: user.locale, actorId: user.id, source: "portal",
    }));
    await audit(req, "portal.service_request", "service_request", sr.id);
    await notifyReceived(sr);
    res.status(201).json({ id: sr.id, reference: sr.reference });
  }),
);

async function visibleRequest(s: PortalScope, id: string) {
  const sr = await prisma.serviceRequest.findFirst({ where: { AND: [{ id }, visibility(s)] } });
  if (!sr) throw notFound("Request");
  return sr;
}

portalServiceRouter.get(
  "/:id",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    const sr = await visibleRequest(s, uuidParam(req));
    const [history, appointments, device] = await Promise.all([
      prisma.serviceStatusHistory.findMany({ where: { serviceRequestId: sr.id, isInternal: false }, orderBy: { createdAt: "desc" }, select: { id: true, toStatus: true, note: true, createdAt: true } }),
      prisma.appointment.findMany({ where: { serviceRequestId: sr.id, status: { not: "CANCELLED" } }, orderBy: { startsAt: "asc" }, select: { id: true, startsAt: true, endsAt: true, status: true } }),
      sr.deviceId ? prisma.device.findUnique({ where: { id: sr.deviceId }, select: { id: true, manufacturerName: true, modelName: true, serialNumber: true } }) : null,
    ]);
    res.json({
      id: sr.id, reference: sr.reference, type: sr.type, status: sr.status, createdAt: sr.createdAt, issueDescription: sr.issueDescription,
      manufacturerName: sr.manufacturerName, modelName: sr.modelName, serialNumber: sr.serialNumber, preferredDate: sr.preferredDate,
      serviceLocation: sr.serviceLocation, workPerformed: ["COMPLETED", "CLOSED", "RESOLVED"].includes(sr.status) ? sr.workPerformed : null,
      device, history, appointments, canCancel: sr.status === "SUBMITTED" && sr.customerId === s.customerId,
    });
  }),
);

portalServiceRouter.post(
  "/:id/cancel",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    const sr = await visibleRequest(s, uuidParam(req));
    if (sr.customerId !== s.customerId) throw notFound("Request");
    if (sr.status !== "SUBMITTED") throw conflict("This request is already being handled. Please call us to cancel it.");
    const { reason } = parseBody(z.object({ reason: z.string().trim().max(500).default("") }), req);
    await prisma.$transaction([
      prisma.serviceRequest.update({ where: { id: sr.id }, data: { status: "CANCELLED" } }),
      prisma.serviceStatusHistory.create({ data: { serviceRequestId: sr.id, fromStatus: "SUBMITTED", toStatus: "CANCELLED", note: reason ? `Cancelled by customer: ${reason}` : "Cancelled by customer", isInternal: false, actorId: req.auth!.user.id } }),
    ]);
    await audit(req, "portal.service_cancel", "service_request", sr.id);
    res.json({ ok: true });
  }),
);
