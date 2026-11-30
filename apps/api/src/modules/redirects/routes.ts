// Redirects (spec §27, §38): automatic 301s when a live address changes, manual and imported redirects,
// hit counting. Chains are collapsed and loops refused, so every redirect is a single hop.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma, type Tx } from "../../core/db.js";
import { ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";

export const adminRedirectsRouter = Router();
export const publicRedirectsRouter = Router();

/** Normalises a site path: leading slash, no trailing slash, no query or fragment. */
export function normalizePath(p: string) {
  let path = p.trim();
  try { if (/^https?:\/\//i.test(path)) path = new URL(path).pathname; } catch { /* keep as is */ }
  path = path.split(/[?#]/)[0]!;
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "");
  try { return decodeURI(path); } catch { return path; }
}
const isExternal = (p: string) => /^https:\/\//i.test(p);

/**
 * Creates or updates a redirect from → to as one hop: redirects that pointed to `from` now point to `to`,
 * a redirect *from* `to` is removed (that address is live again), and a reverse redirect is dropped (no loops).
 */
export async function upsertRedirect(db: Tx | typeof prisma, fromRaw: string, toRaw: string, source: "MANUAL" | "AUTO" | "IMPORT", statusCode = 301, note?: string) {
  const from = normalizePath(fromRaw);
  const to = isExternal(toRaw) ? toRaw.trim() : normalizePath(toRaw);
  if (from === to) return null;
  await db.redirect.deleteMany({ where: { fromPath: to } });
  await db.redirect.updateMany({ where: { toPath: from }, data: { toPath: to } });
  // Collapsing may have produced self-redirects (x → x): remove them.
  await db.$executeRaw`DELETE FROM redirects WHERE from_path = to_path`;
  return db.redirect.upsert({ where: { fromPath: from }, create: { fromPath: from, toPath: to, statusCode, source, note: note ?? null }, update: { toPath: to, statusCode, source, note: note ?? undefined } });
}

/** Call after saving a translation whose address may have changed. Only live content gets a redirect. */
export async function redirectOnSlugChange(oldPath: string | null, newPath: string, wasLive: boolean) {
  if (!oldPath || !wasLive || oldPath === newPath) {
    // A live address must not be shadowed by an old redirect.
    await prisma.redirect.deleteMany({ where: { fromPath: normalizePath(newPath) } });
    return;
  }
  await upsertRedirect(prisma, oldPath, newPath, "AUTO", 301, "Address changed");
}

/* ───── Admin ───── */

const input = z.object({
  fromPath: z.string().trim().min(2).max(500).refine((p) => p.startsWith("/") || /^https?:\/\//.test(p), "Start with /"),
  toPath: z.string().trim().min(1).max(500).refine((p) => p.startsWith("/") || p.startsWith("https://"), "Use a site path starting with / or an https:// address"),
  statusCode: z.union([z.literal(301), z.literal(302), z.literal(308)]).default(301),
  note: z.string().trim().max(300).default(""),
});

async function assertNotLivePage(path: string) {
  const [, locale, ...rest] = normalizePath(path).split("/");
  if (!locale) return;
  const slug = rest.join("/");
  const live = await prisma.pageTranslation.findFirst({ where: { locale, slug, status: "PUBLISHED", page: { deletedAt: null } } });
  if (live) throw conflict("This address belongs to a live page. Unpublish or rename the page first.");
}

adminRedirectsRouter.get(
  "/",
  requirePermission("redirects.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ source: z.enum(["MANUAL", "AUTO", "IMPORT"]).optional(), unused: z.enum(["1"]).optional() }), req);
    const where = {
      ...(f.source ? { source: f.source } : {}),
      ...(f.unused ? { hits: 0 } : {}),
      ...(f.q ? { OR: [{ fromPath: { contains: f.q, mode: "insensitive" as const } }, { toPath: { contains: f.q, mode: "insensitive" as const } }] } : {}),
    };
    const [total, items] = await Promise.all([prisma.redirect.count({ where }), prisma.redirect.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize })]);
    res.json(paged(items, total, f.page, f.pageSize));
  }),
);

adminRedirectsRouter.post(
  "/",
  requirePermission("redirects.create"),
  ah(async (req, res) => {
    const b = parseBody(input, req);
    if (normalizePath(b.fromPath) === normalizePath(b.toPath)) throw badRequest("The redirect points to itself");
    await assertNotLivePage(b.fromPath);
    const r = await upsertRedirect(prisma, b.fromPath, b.toPath, "MANUAL", b.statusCode, b.note);
    await audit(req, "redirect.create", "redirect", r!.id, { from: r!.fromPath, to: r!.toPath });
    res.status(201).json(r);
  }),
);

adminRedirectsRouter.put(
  "/:id",
  requirePermission("redirects.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(input, req);
    if (normalizePath(b.fromPath) === normalizePath(b.toPath)) throw badRequest("The redirect points to itself");
    const before = await prisma.redirect.findUnique({ where: { id } });
    if (!before) throw notFound("Redirect");
    await assertNotLivePage(b.fromPath);
    await prisma.redirect.delete({ where: { id } });
    const r = await upsertRedirect(prisma, b.fromPath, b.toPath, before.source === "IMPORT" ? "IMPORT" : "MANUAL", b.statusCode, b.note);
    await audit(req, "redirect.update", "redirect", id, { before, after: b });
    res.json(r);
  }),
);

adminRedirectsRouter.delete(
  "/:id",
  requirePermission("redirects.delete"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    await prisma.redirect.deleteMany({ where: { id } });
    await audit(req, "redirect.delete", "redirect", id);
    res.status(204).end();
  }),
);

/** Bulk import, one "from,to[,code]" per line (CSV, semicolon or tab separated). Used for the website migration. */
adminRedirectsRouter.post(
  "/import",
  requirePermission("redirects.import"),
  ah(async (req, res) => {
    const { text } = parseBody(z.object({ text: z.string().max(500_000) }), req);
    const errors: { line: number; message: string }[] = [];
    let imported = 0;
    for (const [i, raw] of text.split(/\r?\n/).entries()) {
      const line = raw.trim();
      if (!line || line.startsWith("#") || /^from[,\t;]/i.test(line)) continue;
      const [from, to, code] = line.split(/[,\t;]/).map((x) => x.trim().replace(/^"|"$/g, ""));
      const parsed = input.safeParse({ fromPath: from, toPath: to, statusCode: code ? Number(code) : 301 });
      if (!parsed.success) { errors.push({ line: i + 1, message: parsed.error.issues[0]!.message }); continue; }
      if (normalizePath(parsed.data.fromPath) === normalizePath(parsed.data.toPath)) { errors.push({ line: i + 1, message: "Points to itself" }); continue; }
      await upsertRedirect(prisma, parsed.data.fromPath, parsed.data.toPath, "IMPORT", parsed.data.statusCode);
      imported++;
    }
    await audit(req, "redirect.import", "redirect", "bulk", { imported, errors: errors.length });
    res.json({ imported, errors: errors.slice(0, 100) });
  }),
);

/* ───── Public (used by the web app's request proxy) ───── */

publicRedirectsRouter.get(
  "/map",
  ah(async (_req, res) => {
    const rows = await prisma.redirect.findMany({ select: { fromPath: true, toPath: true, statusCode: true } });
    res.set("Cache-Control", "public, max-age=30");
    res.json({ redirects: Object.fromEntries(rows.map((r) => [r.fromPath, [r.toPath, r.statusCode]])) });
  }),
);

publicRedirectsRouter.post(
  "/hit",
  rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: false, legacyHeaders: false }),
  ah(async (req, res) => {
    const { path } = parseBody(z.object({ path: z.string().max(500) }), req);
    await prisma.redirect.updateMany({ where: { fromPath: normalizePath(path) }, data: { hits: { increment: 1 }, lastHitAt: new Date() } });
    res.status(204).end();
  }),
);
