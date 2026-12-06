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
    // Months in UTC, oldest first; timestamps are stored in UTC.
    const now = new Date();
    const months = Array.from({ length: q.months }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (q.months - 1 - i), 1)));
    const from = months[0]!;
    const rows = await prisma.$queryRaw<{ month: string; service: bigint | number; holiday: bigint | number; breakdowns: bigint | number; advice: bigint | number }[]>`
      SELECT month, SUM(service) AS service, SUM(holiday) AS holiday, SUM(breakdowns) AS breakdowns, SUM(advice) AS advice FROM (
        SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, type <> 'BREAKDOWN' AS service, 0 AS holiday, type = 'BREAKDOWN' AS breakdowns, 0 AS advice
          FROM service_requests WHERE created_at >= ${from}
        UNION ALL SELECT DATE_FORMAT(created_at, '%Y-%m'), 0, 1, 0, 0 FROM holiday_requests WHERE created_at >= ${from}
        UNION ALL SELECT DATE_FORMAT(created_at, '%Y-%m'), 0, 0, 0, 1 FROM inquiries WHERE type = 'CONSULTATION' AND status <> 'SPAM' AND created_at >= ${from}
      ) AS r GROUP BY month`;
    const byMonth = new Map(rows.map((r) => [r.month, r]));
    res.json({
      months: q.months,
      items: months.map((m) => {
        const key = m.toISOString().slice(0, 7);
        const r = byMonth.get(key);
        return { month: key, service: Number(r?.service ?? 0), holiday: Number(r?.holiday ?? 0), breakdowns: Number(r?.breakdowns ?? 0), advice: Number(r?.advice ?? 0) };
      }),
    });
  }),
);
