import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, notFound } from "../../core/errors.js";
import { parseBody } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { invalidateLanguages, languages } from "./service.js";

export const adminLanguagesRouter = Router();

adminLanguagesRouter.get(
  "/",
  requirePermission("languages.view"),
  ah(async (_req, res) => {
    res.json({ items: await languages() });
  }),
);

adminLanguagesRouter.put(
  "/:code",
  requirePermission("languages.manage"),
  ah(async (req, res) => {
    const body = parseBody(
      z.object({
        name: z.string().trim().min(1).max(40),
        locale: z.string().trim().min(2).max(10),
        isEnabled: z.boolean(),
        isDefault: z.boolean(),
        sortOrder: z.number().int().min(0).max(100),
      }),
      req,
    );
    const all = await prisma.language.findMany();
    const current = all.find((l) => l.code === req.params.code);
    if (!current) throw notFound("Language");
    if (body.isDefault && !body.isEnabled) throw badRequest("The default language must be enabled");
    if (current.isDefault && !body.isDefault) throw badRequest("Choose another default language instead of unsetting this one");
    if (!body.isEnabled && all.filter((l) => l.isEnabled && l.code !== current.code).length === 0) {
      throw badRequest("At least one language must stay enabled");
    }
    await prisma.$transaction([
      ...(body.isDefault ? [prisma.language.updateMany({ where: { NOT: { code: current.code } }, data: { isDefault: false } })] : []),
      prisma.language.update({ where: { code: current.code }, data: body }),
    ]);
    invalidateLanguages();
    await audit(req, "language.update", "language", current.code, { before: current, after: body });
    res.json({ items: await languages() });
  }),
);
