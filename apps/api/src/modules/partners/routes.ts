// Partner / manufacturer logos (spec §7.7, §25.2 "Partner Logos"), managed in the admin.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, notFound } from "../../core/errors.js";
import { parseBody, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { mediaUrls } from "../catalogue/service.js";

export const adminPartnersRouter = Router();
export const publicPartnersRouter = Router();

const input = z.object({
  name: z.string().trim().min(1).max(120),
  logoId: z.uuid(),
  url: z.union([z.literal(""), z.url().refine((u) => u.startsWith("https://"), "Must start with https://")]).default(""),
  isVisible: z.boolean().default(true),
});

async function withLogos(rows: { id: string; name: string; logoId: string; url: string | null; sortOrder: number; isVisible: boolean }[], locale = "nl") {
  const media = new Map((await prisma.media.findMany({ where: { id: { in: rows.map((r) => r.logoId) }, deletedAt: null } })).map((m) => [m.id, m]));
  return rows.flatMap((r) => {
    const m = media.get(r.logoId);
    return m ? [{ ...r, url: r.url ?? "", logo: mediaUrls(m, locale) }] : [];
  });
}

publicPartnersRouter.get(
  "/",
  ah(async (req, res) => {
    const locale = typeof req.query.locale === "string" ? req.query.locale : "nl";
    const rows = await prisma.partner.findMany({ where: { isVisible: true }, orderBy: { sortOrder: "asc" } });
    res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=120");
    res.json({ items: (await withLogos(rows, locale)).map(({ id, name, url, logo }) => ({ id, name, url, logo: { url: logo.url, small: logo.small, width: logo.width, height: logo.height } })) });
  }),
);

adminPartnersRouter.get(
  "/",
  requirePermission("partners.view"),
  ah(async (_req, res) => {
    const rows = await prisma.partner.findMany({ orderBy: { sortOrder: "asc" } });
    res.json({ items: await withLogos(rows) });
  }),
);

const assertLogo = async (logoId: string) => {
  const m = await prisma.media.findFirst({ where: { id: logoId, deletedAt: null, visibility: "PUBLIC", mimeType: { startsWith: "image/" } } });
  if (!m) throw badRequest("Choose a public image from the media library as logo");
};

adminPartnersRouter.post(
  "/",
  requirePermission("partners.create"),
  ah(async (req, res) => {
    const b = parseBody(input, req);
    await assertLogo(b.logoId);
    const max = await prisma.partner.aggregate({ _max: { sortOrder: true } });
    const p = await prisma.partner.create({ data: { ...b, url: b.url || null, sortOrder: (max._max.sortOrder ?? 0) + 10 } });
    await audit(req, "partner.create", "partner", p.id, b);
    res.status(201).json({ id: p.id });
  }),
);

adminPartnersRouter.put(
  "/order",
  requirePermission("partners.edit"),
  ah(async (req, res) => {
    const { ids } = parseBody(z.object({ ids: z.array(z.uuid()).max(200) }), req);
    await prisma.$transaction(ids.map((id, i) => prisma.partner.update({ where: { id }, data: { sortOrder: (i + 1) * 10 } })));
    await audit(req, "partner.reorder", "partner", "*", { ids });
    res.json({ ok: true });
  }),
);

adminPartnersRouter.put(
  "/:id",
  requirePermission("partners.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(input, req);
    await assertLogo(b.logoId);
    if (!(await prisma.partner.findUnique({ where: { id } }))) throw notFound("Partner");
    await prisma.partner.update({ where: { id }, data: { ...b, url: b.url || null } });
    await audit(req, "partner.update", "partner", id, b);
    res.json({ ok: true });
  }),
);

adminPartnersRouter.delete(
  "/:id",
  requirePermission("partners.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    await prisma.partner.delete({ where: { id } }).catch(() => { throw notFound("Partner"); });
    await audit(req, "partner.delete", "partner", id);
    res.status(204).end();
  }),
);
