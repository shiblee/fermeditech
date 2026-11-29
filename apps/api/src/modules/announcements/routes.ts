import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, badRequest, notFound } from "../../core/errors.js";
import { parseBody, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";

export const adminAnnouncementsRouter = Router();

const input = z
  .object({
    severity: z.enum(["INFO", "WARNING", "URGENT"]),
    isActive: z.boolean(),
    startsAt: z.iso.datetime().nullable().default(null),
    endsAt: z.iso.datetime().nullable().default(null),
    translations: z.record(
      z.string(),
      z.object({
        text: z.string().trim().max(300),
        linkLabel: z.string().trim().max(40).default(""),
        linkUrl: z
          .string()
          .trim()
          .max(500)
          .refine((v) => v === "" || v.startsWith("/") || /^(https:\/\/|tel:|mailto:)/.test(v), "Invalid link")
          .default(""),
      }),
    ),
  })
  .refine((a) => !a.startsAt || !a.endsAt || a.endsAt > a.startsAt, "End must be after start");

const toData = (a: z.infer<typeof input>) => ({
  severity: a.severity,
  isActive: a.isActive,
  startsAt: a.startsAt ? new Date(a.startsAt) : null,
  endsAt: a.endsAt ? new Date(a.endsAt) : null,
  translations: a.translations,
});

adminAnnouncementsRouter.get(
  "/",
  requirePermission("announcements.view"),
  ah(async (_req, res) => {
    res.json({ items: await prisma.announcement.findMany({ orderBy: { createdAt: "desc" } }) });
  }),
);

adminAnnouncementsRouter.post(
  "/",
  requirePermission("announcements.create"),
  ah(async (req, res) => {
    const a = parseBody(input, req);
    if (!Object.values(a.translations).some((t) => t.text)) throw badRequest("Enter the announcement text in at least one language");
    const created = await prisma.announcement.create({ data: toData(a) });
    await audit(req, "announcement.create", "announcement", created.id, a);
    res.status(201).json(created);
  }),
);

adminAnnouncementsRouter.put(
  "/:id",
  requirePermission("announcements.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const a = parseBody(input, req);
    if (!(await prisma.announcement.findUnique({ where: { id } }))) throw notFound("Announcement");
    const updated = await prisma.announcement.update({ where: { id }, data: toData(a) });
    await audit(req, "announcement.update", "announcement", id, a);
    res.json(updated);
  }),
);

adminAnnouncementsRouter.delete(
  "/:id",
  requirePermission("announcements.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    await prisma.announcement.delete({ where: { id } }).catch(() => {
      throw notFound("Announcement");
    });
    await audit(req, "announcement.delete", "announcement", id);
    res.status(204).end();
  }),
);

export async function activeAnnouncements(locale: string) {
  const now = new Date();
  const rows = await prisma.announcement.findMany({
    where: {
      isActive: true,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
    },
    orderBy: { createdAt: "desc" },
  });
  return rows.flatMap((r) => {
    const t = (r.translations as Record<string, { text: string; linkLabel: string; linkUrl: string }>)[locale];
    return t?.text ? [{ id: r.id, severity: r.severity, ...t }] : [];
  });
}
