import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah } from "../../core/errors.js";
import { paged, pagination, parseQuery } from "../../core/http.js";
import { can, requirePermission } from "../../core/rbac.js";

export const adminDashboardRouter = Router();
export const adminAuditRouter = Router();

adminDashboardRouter.get(
  "/",
  requirePermission("dashboard.view"),
  ah(async (req, res) => {
    const widgets: Record<string, unknown> = {};

    if (can(req, "pages.view")) {
      // Language versions waiting for review (shown as an alert).
      widgets.content = { awaitingReview: await prisma.pageTranslation.count({ where: { status: "IN_REVIEW", page: { deletedAt: null } } }) };
    }
    if (can(req, "products.view")) {
      // Catalogue totals. Product manuals = the documents in Admin → Product manuals (not certificates, not archived).
      const [products, manufacturers, manuals] = await Promise.all([
        prisma.product.count(),
        prisma.manufacturer.count(),
        prisma.document.count({ where: { type: { not: "CERTIFICATE" }, status: { not: "ARCHIVED" } } }),
      ]);
      widgets.catalogue = { products, manufacturers, manuals };
    }
    {
      // Totals per section (all time) with how many are still open / new: the dashboard's request cards.
      const open = { notIn: ["COMPLETED", "CLOSED", "CANCELLED", "RESOLVED"] };
      const inquiry = (type: object) => ({ ...type, status: { not: "SPAM" } });
      const count = <T,>(ok: boolean, run: () => Promise<T>) => (ok ? run() : Promise.resolve(null));
      const [svcTotal, svcOpen, brkTotal, brkOpen, holTotal, holOpen, advTotal, advNew, conTotal, conNew] = await Promise.all([
        count(can(req, "service_requests.view"), () => prisma.serviceRequest.count({ where: { type: { not: "BREAKDOWN" } } })),
        count(can(req, "service_requests.view"), () => prisma.serviceRequest.count({ where: { type: { not: "BREAKDOWN" }, status: open } })),
        count(can(req, "breakdowns.view"), () => prisma.serviceRequest.count({ where: { type: "BREAKDOWN" } })),
        count(can(req, "breakdowns.view"), () => prisma.serviceRequest.count({ where: { type: "BREAKDOWN", status: open } })),
        count(can(req, "holiday.view"), () => prisma.holidayRequest.count()),
        count(can(req, "holiday.view"), () => prisma.holidayRequest.count({ where: { status: open } })),
        count(can(req, "inquiries.view"), () => prisma.inquiry.count({ where: inquiry({ type: "CONSULTATION" }) })),
        count(can(req, "inquiries.view"), () => prisma.inquiry.count({ where: { type: "CONSULTATION", status: "NEW", archivedAt: null } })),
        count(can(req, "inquiries.view"), () => prisma.inquiry.count({ where: inquiry({ type: { not: "CONSULTATION" } }) })),
        count(can(req, "inquiries.view"), () => prisma.inquiry.count({ where: { type: { not: "CONSULTATION" }, status: "NEW", archivedAt: null } })),
      ]);
      const pair = (total: number | null, sub: number | null) => (total === null ? null : { total, open: sub ?? 0 });
      widgets.totals = {
        service: pair(svcTotal, svcOpen), holiday: pair(holTotal, holOpen), breakdowns: pair(brkTotal, brkOpen),
        advice: pair(advTotal, advNew), contact: pair(conTotal, conNew),
      };
    }
    if (can(req, "inquiries.view")) {
      // Contact messages and Tailored advice requests (type CONSULTATION) are separate admin sections.
      const [fresh, advice] = await Promise.all([
        prisma.inquiry.count({ where: { archivedAt: null, status: "NEW", type: { not: "CONSULTATION" } } }),
        prisma.inquiry.count({ where: { archivedAt: null, status: "NEW", type: "CONSULTATION" } }),
      ]);
      widgets.inquiries = { new: fresh, adviceNew: advice };
    }
    if (can(req, "breakdowns.view")) {
      // Open breakdowns (shown as an alert).
      widgets.service = { openBreakdowns: await prisma.serviceRequest.count({ where: { type: "BREAKDOWN", status: { notIn: ["COMPLETED", "CLOSED", "CANCELLED", "RESOLVED"] } } }) };
    }
    if (can(req, "inventory.view")) {
      // Units past their expected return date (Products → Units, assignments & history).
      const late = await prisma.unitAssignment.findMany({
        where: { returnedAt: null, expectedReturnAt: { lt: new Date() } }, orderBy: { expectedReturnAt: "asc" }, take: 10,
        select: { reference: true, expectedReturnAt: true, contactCity: true, unit: { select: { id: true, serialNumber: true, productId: true, product: { select: { translations: { select: { locale: true, name: true } } } } } } },
      });
      const total = late.length < 10 ? late.length : await prisma.unitAssignment.count({ where: { returnedAt: null, expectedReturnAt: { lt: new Date() } } });
      widgets.unitReturns = {
        overdue: total,
        items: late.map((a) => ({
          reference: a.reference, expectedReturnAt: a.expectedReturnAt, city: a.contactCity ?? "",
          unit: { id: a.unit.id, serialNumber: a.unit.serialNumber, productId: a.unit.productId, product: a.unit.product.translations.find((t) => t.locale === "nl")?.name ?? a.unit.product.translations[0]?.name ?? "" },
        })),
      };
    }
    if (can(req, "holiday.view")) {
      const soon = new Date(Date.now() + 14 * 86_400_000);
      const [open, departing] = await Promise.all([
        prisma.holidayRequest.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }),
        prisma.holidayRequest.count({ where: { travelFrom: { lte: soon, gte: new Date() }, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }), // not yet scheduled
      ]);
      widgets.holiday = { toReview: open, departingNotReady: departing };
    }
    if (can(req, "email_logs.view")) {
      widgets.email = { failed: await prisma.emailLog.count({ where: { status: "FAILED", createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }) };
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
        include: { actor: { select: { name: true, email: true } } },
      }),
    ]);
    res.json(paged(items.map((i) => ({ ...i, id: Number(i.id) })), total, page, pageSize));
  }),
);
