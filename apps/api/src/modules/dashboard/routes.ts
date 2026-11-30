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
