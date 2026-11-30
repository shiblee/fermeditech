// Admin: retention policies (view, adjust period, switch on/off, preview, run now).
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, notFound } from "../../core/errors.js";
import { parseBody } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { ensurePolicies, POLICIES, runRetention } from "./service.js";

export const adminRetentionRouter = Router();

adminRetentionRouter.get(
  "/",
  requirePermission("privacy.view"),
  ah(async (_req, res) => {
    await ensurePolicies();
    const rows = await prisma.retentionPolicy.findMany();
    const preview = await runRetention({ dryRun: true });
    res.json({
      items: POLICIES.map((d) => {
        const r = rows.find((x) => x.entity === d.entity)!;
        return { ...d, retainDays: r.retainDays, isActive: r.isActive, lastRunAt: r.lastRunAt, lastResult: r.lastResult, defaultDays: d.retainDays, dueNow: preview[d.entity] ?? 0 };
      }),
    });
  }),
);

adminRetentionRouter.put(
  "/:entity",
  requirePermission("privacy.manage"),
  ah(async (req, res) => {
    const def = POLICIES.find((p) => p.entity === req.params.entity);
    if (!def) throw notFound("Policy");
    const b = parseBody(z.object({ retainDays: z.number().int().min(1).max(3650), isActive: z.boolean() }), req);
    if (b.retainDays < def.minDays) throw badRequest(`Keep this data for at least ${def.minDays} days`);
    const before = await prisma.retentionPolicy.findUnique({ where: { entity: def.entity } });
    await prisma.retentionPolicy.update({ where: { entity: def.entity }, data: { ...b, updatedBy: req.auth!.user.id } });
    await audit(req, "retention.update", "retention_policy", def.entity, { before: { retainDays: before?.retainDays, isActive: before?.isActive }, after: b });
    res.json({ ok: true });
  }),
);

adminRetentionRouter.post(
  "/run",
  requirePermission("privacy.manage"),
  ah(async (req, res) => {
    const { entity } = parseBody(z.object({ entity: z.string().max(40).optional() }), req);
    const result = await runRetention({ only: entity, force: true });
    await audit(req, "retention.run", "retention_policy", entity ?? "all", result);
    res.json({ result });
  }),
);
