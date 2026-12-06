// Dashboard reports: month-by-month requests for the four services (Monthly progress).
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah } from "../../core/errors.js";
import { parseQuery } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";

export const adminReportsRouter = Router();

/**
 * Month-by-month requests for the four services (Dashboard → Monthly progress): maintenance and repair, holiday
 * oxygen, breakdowns and tailored advice, for the last 3, 6 or 12 months including the current one.
 */
adminReportsRouter.get(
  "/monthly",
  requirePermission("reports.view"),
  ah(async (req, res) => {
    const q = parseQuery(z.object({ months: z.coerce.number().int().refine((n) => [3, 6, 12].includes(n), "Choose 3, 6 or 12 months").default(6) }), req);
    const rows = await prisma.$queryRaw<{ month: Date; service: bigint; holiday: bigint; breakdowns: bigint; advice: bigint }[]>`
      SELECT m.month,
        (SELECT count(*) FROM service_requests WHERE type <> 'BREAKDOWN' AND date_trunc('month', created_at) = m.month) AS service,
        (SELECT count(*) FROM holiday_requests WHERE date_trunc('month', created_at) = m.month) AS holiday,
        (SELECT count(*) FROM service_requests WHERE type = 'BREAKDOWN' AND date_trunc('month', created_at) = m.month) AS breakdowns,
        (SELECT count(*) FROM inquiries WHERE type = 'CONSULTATION' AND status <> 'SPAM' AND date_trunc('month', created_at) = m.month) AS advice
      FROM generate_series(date_trunc('month', now()) - make_interval(months => ${q.months - 1}), date_trunc('month', now()), interval '1 month') AS m(month)
      ORDER BY 1`;
    res.json({
      months: q.months,
      items: rows.map((r) => ({ month: r.month.toISOString().slice(0, 7), service: Number(r.service), holiday: Number(r.holiday), breakdowns: Number(r.breakdowns), advice: Number(r.advice) })),
    });
  }),
);
