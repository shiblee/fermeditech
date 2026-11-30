// Admin: e-mail delivery log (spec §24). Message bodies are not stored; only metadata.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { env } from "../../core/env.js";
import { processEmailQueue } from "../../core/mail.js";

export const adminEmailLogsRouter = Router();

adminEmailLogsRouter.get(
  "/",
  requirePermission("email_logs.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ status: z.enum(["QUEUED", "SENDING", "SENT", "FAILED", "SKIPPED"]).optional() }), req);
    const where = {
      ...(f.status ? { status: f.status } : {}),
      ...(f.q ? { OR: [{ recipient: { contains: f.q, mode: "insensitive" as const } }, { templateKey: { contains: f.q } }, { subject: { contains: f.q, mode: "insensitive" as const } }] } : {}),
    };
    const [total, items, counts] = await Promise.all([
      prisma.emailLog.count({ where }),
      prisma.emailLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, omit: { payload: true } }),
      prisma.emailLog.groupBy({ by: ["status"], _count: true }),
    ]);
    res.json({ ...paged(items, total, f.page, f.pageSize), counts: Object.fromEntries(counts.map((c) => [c.status, c._count])), transport: env.SMTP_URL ? "smtp" : "outbox" });
  }),
);

adminEmailLogsRouter.post(
  "/:id/retry",
  requirePermission("email_logs.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const row = await prisma.emailLog.findUnique({ where: { id } });
    if (!row) throw notFound("E-mail");
    // Template variables are deleted after the final failure, so only queued messages can be pushed again.
    if (row.status !== "QUEUED") throw conflict(row.status === "FAILED" ? "This e-mail failed permanently. Trigger the action again (for example, resend the invitation)." : "Only queued e-mails can be retried");
    await prisma.emailLog.update({ where: { id }, data: { nextAttemptAt: new Date() } });
    await processEmailQueue();
    await audit(req, "email.retry", "email_log", id);
    res.json({ ok: true });
  }),
);
