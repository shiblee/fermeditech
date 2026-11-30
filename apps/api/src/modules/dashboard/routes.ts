import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah } from "../../core/errors.js";
import { paged, pagination, parseQuery } from "../../core/http.js";
import { can, requirePermission } from "../../core/rbac.js";
import { enabledLocales } from "../languages/service.js";
import { completeness, isLive } from "../pages/service.js";

export const adminDashboardRouter = Router();
export const adminAuditRouter = Router();

adminDashboardRouter.get(
  "/",
  requirePermission("dashboard.view"),
  ah(async (req, res) => {
    const locales = await enabledLocales();
    const widgets: Record<string, unknown> = {};

    if (can(req, "pages.view")) {
      const pages = await prisma.page.findMany({
        where: { deletedAt: null },
        include: { translations: { include: { _count: { select: { sections: true } } } } },
      });
      widgets.content = {
        pages: pages.length,
        byLocale: Object.fromEntries(
          locales.map((l) => {
            const ts = pages.map((p) => ({ p, t: p.translations.find((t) => t.locale === l) }));
            const live = ts.filter(({ t }) => t && isLive(t)).length;
            const avg = ts.length
              ? Math.round(ts.reduce((sum, { p, t }) => sum + (t ? completeness(t, p.systemKey === "home").percent : 0), 0) / ts.length)
              : 100;
            return [l, { live, drafts: ts.filter(({ t }) => t && !isLive(t)).length, missing: ts.filter(({ t }) => !t).length, completeness: avg }];
          }),
        ),
        awaitingReview: pages.flatMap((p) => p.translations.filter((t) => t.status === "IN_REVIEW")).length,
      };
    }
    if (can(req, "translations.view")) {
      const total = await prisma.translationString.groupBy({ by: ["locale"], _count: true, where: { NOT: { value: "" } } });
      const keys = await prisma.translationString.findMany({ distinct: ["namespace", "key"], select: { key: true } });
      widgets.uiStrings = Object.fromEntries(
        locales.map((l) => [l, keys.length ? Math.round(((total.find((t) => t.locale === l)?._count ?? 0) / keys.length) * 100) : 100]),
      );
    }
    if (can(req, "inquiries.view")) {
      const [open, fresh] = await Promise.all([
        prisma.inquiry.count({ where: { archivedAt: null, status: { in: ["NEW", "IN_PROGRESS", "AWAITING_CUSTOMER"] } } }),
        prisma.inquiry.count({ where: { archivedAt: null, status: "NEW" } }),
      ]);
      widgets.inquiries = { open, new: fresh };
    }
    if (can(req, "devices.view")) {
      const [pending, corrections, due, active] = await Promise.all([
        prisma.device.count({ where: { archivedAt: null, registrationStatus: { in: ["SUBMITTED", "VERIFICATION_PENDING"] } } }),
        prisma.device.count({ where: { archivedAt: null, registrationStatus: "CORRECTION_REQUESTED" } }),
        prisma.device.count({ where: { archivedAt: null, registrationStatus: "APPROVED", maintenanceStatus: "MAINTENANCE_DUE" } }),
        prisma.device.count({ where: { archivedAt: null, operationalStatus: "ACTIVE" } }),
      ]);
      widgets.devices = { pendingRegistrations: pending, awaitingCustomer: corrections, maintenanceDue: due, active };
    }
    if (can(req, "service_requests.view") || can(req, "breakdowns.view")) {
      const open = { notIn: ["COMPLETED", "CLOSED", "CANCELLED", "RESOLVED"] };
      const [breakdowns, service, unassigned, today] = await Promise.all([
        can(req, "breakdowns.view") ? prisma.serviceRequest.count({ where: { type: "BREAKDOWN", status: open } }) : 0,
        can(req, "service_requests.view") ? prisma.serviceRequest.count({ where: { type: { not: "BREAKDOWN" }, status: open } }) : 0,
        prisma.serviceRequest.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW", "ASSESSED"] }, assignments: { none: { unassignedAt: null } } } }),
        prisma.appointment.count({ where: { status: { in: ["PLANNED", "CONFIRMED"] }, startsAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)), lt: new Date(new Date().setHours(24, 0, 0, 0)) } } }),
      ]);
      widgets.service = { openBreakdowns: breakdowns, openRequests: service, unassigned, appointmentsToday: today };
    }
    if (can(req, "quotations.view")) {
      const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      const [awaitingApproval, sent, accepted] = await Promise.all([
        prisma.quotation.count({ where: { status: "PENDING_APPROVAL" } }),
        prisma.quotation.count({ where: { status: "SENT" } }),
        prisma.quotation.aggregate({ where: { status: "ACCEPTED", decidedAt: { gte: monthStart } }, _sum: { totalCents: true }, _count: true }),
      ]);
      widgets.quotations = { awaitingApproval, sent, acceptedThisMonth: accepted._count, acceptedThisMonthCents: accepted._sum.totalCents ?? 0 };
    }
    if (can(req, "rentals.view")) {
      const now = new Date();
      const in2 = new Date(now.getTime() + 2 * 86_400_000);
      const [requests, goingOut, overdue, out] = await Promise.all([
        prisma.rentalBooking.count({ where: { status: "REQUESTED" } }),
        prisma.rentalBooking.count({ where: { status: "CONFIRMED", startsAt: { lte: in2 } } }),
        prisma.rentalBooking.count({ where: { status: { in: ["OUT", "EXTENDED"] }, endsAt: { lt: now } } }),
        prisma.rentalBooking.count({ where: { status: { in: ["OUT", "EXTENDED"] } } }),
      ]);
      widgets.rentals = { requests, goingOut, overdue, out };
    }
    if (can(req, "holiday.view")) {
      const soon = new Date(Date.now() + 14 * 86_400_000);
      const [open, departing] = await Promise.all([
        prisma.holidayRequest.count({ where: { status: { in: ["SUBMITTED", "REQUIREMENTS_REVIEW"] } } }),
        prisma.holidayRequest.count({ where: { travelFrom: { lte: soon, gte: new Date() }, status: { in: ["SUBMITTED", "REQUIREMENTS_REVIEW", "AVAILABILITY_CONFIRMED", "QUOTATION", "ACCEPTED", "EQUIPMENT_RESERVED"] } } }),
      ]);
      widgets.holiday = { toReview: open, departingNotReady: departing };
    }
    if (can(req, "customers.view")) {
      const [customers, portalAccounts, organizations] = await Promise.all([
        prisma.customer.count({ where: { anonymizedAt: null } }),
        prisma.user.count({ where: { type: "CUSTOMER", deletedAt: null, emailVerifiedAt: { not: null } } }),
        prisma.organization.count({ where: { deletedAt: null } }),
      ]);
      widgets.customers = { customers, portalAccounts, organizations };
    }
    if (can(req, "email_logs.view")) {
      widgets.email = { failed: await prisma.emailLog.count({ where: { status: "FAILED", createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }) };
    }
    if (can(req, "media.view")) widgets.media = { files: await prisma.media.count({ where: { deletedAt: null } }) };
    if (can(req, "users.view")) {
      const staff = await prisma.user.findMany({ where: { type: "STAFF", deletedAt: null }, select: { mfaEnabledAt: true, isActive: true } });
      widgets.users = { staff: staff.length, active: staff.filter((s) => s.isActive).length, withoutMfa: staff.filter((s) => !s.mfaEnabledAt).length };
    }
    if (can(req, "audit_logs.view")) {
      widgets.recentActivity = await prisma.auditLog.findMany({
        orderBy: { id: "desc" },
        take: 10,
        select: { id: true, action: true, entityType: true, entityId: true, createdAt: true, actor: { select: { firstName: true, lastName: true } } },
      });
    }
    res.json({ widgets: JSON.parse(JSON.stringify(widgets, (_k, v) => (typeof v === "bigint" ? Number(v) : v))) });
  }),
);

adminAuditRouter.get(
  "/",
  requirePermission("audit_logs.view"),
  ah(async (req, res) => {
    const { page, pageSize, q } = parseQuery(pagination.extend({ entityType: z.string().max(40).optional() }), req);
    const entityType = typeof req.query.entityType === "string" ? req.query.entityType : undefined;
    const where = {
      ...(entityType ? { entityType } : {}),
      ...(q ? { OR: [{ action: { contains: q } }, { entityId: { contains: q } }] } : {}),
    };
    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { id: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { actor: { select: { firstName: true, lastName: true, email: true } } },
      }),
    ]);
    res.json(paged(items.map((i) => ({ ...i, id: Number(i.id) })), total, page, pageSize));
  }),
);
