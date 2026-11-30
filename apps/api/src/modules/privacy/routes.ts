// Data subject requests (spec §32): public intake with e-mail verification, portal self-service,
// admin queue with statutory due dates, export and erasure.
import { Router } from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { env } from "../../core/env.js";
import { ah, AppError, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { randomToken, sha256 } from "../../core/crypto.js";
import { queueEmail } from "../../core/mail.js";
import { nextReference } from "../../core/reference.js";
import { privateDir } from "../../core/storage.js";
import { anonymiseCustomer, buildExport, storeExport } from "./service.js";

export const publicPrivacyRouter = Router();
export const portalPrivacyRouter = Router();
export const adminPrivacyRouter = Router();

const TYPES = ["ACCESS", "RECTIFICATION", "ERASURE", "RESTRICTION", "PORTABILITY", "OBJECTION"] as const;
const TYPE_LABEL: Record<string, { nl: string; en: string }> = {
  ACCESS: { nl: "inzage in uw gegevens", en: "access to your data" }, RECTIFICATION: { nl: "correctie van gegevens", en: "correction of data" },
  ERASURE: { nl: "verwijdering van gegevens", en: "erasure of data" }, RESTRICTION: { nl: "beperking van de verwerking", en: "restriction of processing" },
  PORTABILITY: { nl: "overdracht van gegevens", en: "data portability" }, OBJECTION: { nl: "bezwaar tegen verwerking", en: "objection to processing" },
};
const STATUS_LABEL: Record<string, { nl: string; en: string }> = {
  IN_PROGRESS: { nl: "in behandeling", en: "in progress" }, COMPLETED: { nl: "afgerond", en: "completed" }, REJECTED: { nl: "afgewezen", en: "rejected" },
};
const VERIFY_DAYS = 7;
const dueDate = () => { const d = new Date(); d.setMonth(d.getMonth() + 1); return d; }; // statutory: one month (art. 12(3))

publicPrivacyRouter.post(
  "/",
  rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please contact us by e-mail." } } }),
  ah(async (req, res) => {
    const b = parseBody(z.object({
      type: z.enum(TYPES), email: z.email("Enter a valid e-mail address").max(200), name: z.string().trim().max(160).default(""),
      details: z.string().trim().max(3000).default(""), locale: z.enum(["nl", "en"]).default("nl"),
      website: z.string().max(200).default(""), startedAt: z.number().int(),
    }), req);
    if (b.website || Date.now() - b.startedAt < 3000) { res.status(201).json({ ok: true }); return; }
    const email = b.email.toLowerCase();
    const token = randomToken();
    const customer = await prisma.customer.findUnique({ where: { email }, select: { id: true } });
    const r = await prisma.$transaction(async (tx) => tx.privacyRequest.create({
      data: { reference: await nextReference(tx, "PRV"), type: b.type, email, name: b.name || null, details: b.details || null, locale: b.locale, customerId: customer?.id ?? null, status: "RECEIVED", dueAt: dueDate(), verifyTokenHash: sha256(token) },
    }));
    await queueEmail({ to: email, templateKey: "privacy.verify", locale: b.locale, relatedType: "privacy_request", relatedId: r.id, vars: { reference: r.reference, typeLabel: TYPE_LABEL[b.type]![b.locale], actionUrl: `${env.WEB_ORIGIN}/${b.locale}/privacy-request?token=${token}` } });
    // The same answer whether or not we know the address.
    res.status(201).json({ ok: true });
  }),
);

publicPrivacyRouter.post(
  "/verify",
  rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: false, legacyHeaders: false }),
  ah(async (req, res) => {
    const { token } = parseBody(z.object({ token: z.string().min(20).max(100) }), req);
    const r = await prisma.privacyRequest.findUnique({ where: { verifyTokenHash: sha256(token) } });
    if (!r || r.createdAt.getTime() < Date.now() - VERIFY_DAYS * 86_400_000) throw new AppError(400, "TOKEN_INVALID", "This link is invalid or has expired. Please submit the request again.");
    if (r.status === "RECEIVED") await prisma.privacyRequest.update({ where: { id: r.id }, data: { status: "IDENTITY_VERIFIED", verifiedAt: new Date(), verifyTokenHash: null } });
    res.json({ ok: true, reference: r.reference });
  }),
);

/* ───── Portal: the signed-in account proves identity ───── */

portalPrivacyRouter.get(
  "/export",
  ah(async (req, res) => {
    const c = await prisma.customer.findUnique({ where: { userId: req.auth!.user.id } });
    if (!c) throw notFound("Customer");
    await audit(req, "privacy.self_export", "customer", c.id);
    res.set("Content-Type", "application/json; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="fermeditech-my-data-${new Date().toISOString().slice(0, 10)}.json"`);
    res.set("Cache-Control", "private, no-store");
    res.send(JSON.stringify(await buildExport(c.id), null, 2));
  }),
);

portalPrivacyRouter.post(
  "/requests",
  ah(async (req, res) => {
    const b = parseBody(z.object({ type: z.enum(TYPES), details: z.string().trim().max(3000).default("") }), req);
    const u = req.auth!.user;
    const c = await prisma.customer.findUnique({ where: { userId: u.id } });
    if (await prisma.privacyRequest.findFirst({ where: { email: u.email, type: b.type, status: { in: ["RECEIVED", "IDENTITY_VERIFIED", "IN_PROGRESS"] } } })) throw conflict("A request of this kind is already being handled");
    const r = await prisma.$transaction(async (tx) => tx.privacyRequest.create({
      data: { reference: await nextReference(tx, "PRV"), type: b.type, email: u.email, name: `${u.firstName} ${u.lastName}`, details: b.details || null, locale: u.locale, customerId: c?.id ?? null, status: "IDENTITY_VERIFIED", verifiedAt: new Date(), source: "portal", dueAt: dueDate() },
    }));
    await audit(req, "privacy.request", "privacy_request", r.id, { type: b.type });
    res.status(201).json({ reference: r.reference });
  }),
);

/* ───── Admin queue ───── */

adminPrivacyRouter.get(
  "/",
  requirePermission("privacy.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ state: z.enum(["open", "closed", "all"]).default("open") }), req);
    const where = { ...(f.state === "open" ? { status: { in: ["RECEIVED", "IDENTITY_VERIFIED", "IN_PROGRESS"] } } : f.state === "closed" ? { status: { in: ["COMPLETED", "REJECTED"] } } : {}), ...(f.q ? { OR: [{ email: { contains: f.q, mode: "insensitive" as const } }, { reference: { contains: f.q, mode: "insensitive" as const } }] } : {}) };
    const [total, items] = await Promise.all([prisma.privacyRequest.count({ where }), prisma.privacyRequest.findMany({ where, orderBy: { dueAt: "asc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, omit: { verifyTokenHash: true } })]);
    res.json(paged(items, total, f.page, f.pageSize));
  }),
);

adminPrivacyRouter.get(
  "/:id",
  requirePermission("privacy.view"),
  ah(async (req, res) => {
    const r = await prisma.privacyRequest.findUnique({ where: { id: uuidParam(req) }, omit: { verifyTokenHash: true } });
    if (!r) throw notFound("Request");
    const customer = await prisma.customer.findFirst({ where: { OR: [{ id: r.customerId ?? undefined }, { email: r.email }] }, include: { _count: { select: { inquiries: true, devices: true, serviceRequests: true, quotations: true, rentalBookings: true, holidayRequests: true, trainingBookings: true } } } });
    await audit(req, "privacy.view", "privacy_request", r.id);
    res.json({ ...r, customer, overdue: !["COMPLETED", "REJECTED"].includes(r.status) && r.dueAt < new Date() });
  }),
);

adminPrivacyRouter.post(
  "/:id/export",
  requirePermission("privacy.export"),
  ah(async (req, res) => {
    const r = await prisma.privacyRequest.findUnique({ where: { id: uuidParam(req) } });
    if (!r) throw notFound("Request");
    if (r.status === "RECEIVED") throw conflict("Wait until the requester has confirmed their identity");
    const c = await prisma.customer.findFirst({ where: { OR: [{ id: r.customerId ?? undefined }, { email: r.email }] } });
    if (!c) throw conflict("No customer data found for this address");
    const key = await storeExport(c.id, r.reference);
    await prisma.privacyRequest.update({ where: { id: r.id }, data: { exportKey: key, customerId: c.id, status: r.status === "IDENTITY_VERIFIED" ? "IN_PROGRESS" : r.status, handledBy: req.auth!.user.id } });
    await audit(req, "privacy.export", "privacy_request", r.id);
    res.json({ ok: true });
  }),
);

adminPrivacyRouter.get(
  "/:id/export",
  requirePermission("privacy.export"),
  ah(async (req, res) => {
    const r = await prisma.privacyRequest.findUnique({ where: { id: uuidParam(req) } });
    if (!r?.exportKey) throw notFound("Export");
    await audit(req, "privacy.export_download", "privacy_request", r.id);
    res.set("Content-Type", "application/json; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${r.reference}-export.json"`);
    res.send(await readFile(path.join(privateDir, r.exportKey)));
  }),
);

adminPrivacyRouter.post(
  "/:id/erase",
  requirePermission("privacy.delete"),
  ah(async (req, res) => {
    const r = await prisma.privacyRequest.findUnique({ where: { id: uuidParam(req) } });
    if (!r) throw notFound("Request");
    if (r.type !== "ERASURE") throw badRequest("Only erasure requests lead to anonymisation");
    if (r.status === "RECEIVED") throw conflict("Wait until the requester has confirmed their identity");
    const { confirm } = parseBody(z.object({ confirm: z.literal(r.email, { message: "Type the e-mail address to confirm" }) }), req);
    void confirm;
    const c = await prisma.customer.findFirst({ where: { OR: [{ id: r.customerId ?? undefined }, { email: r.email }] } });
    if (!c) throw conflict("No customer data found for this address");
    const result = await anonymiseCustomer(c.id);
    await prisma.privacyRequest.update({ where: { id: r.id }, data: { customerId: c.id, status: "IN_PROGRESS", handledBy: req.auth!.user.id } });
    await audit(req, "privacy.erase", "privacy_request", r.id, result);
    res.json(result);
  }),
);

adminPrivacyRouter.post(
  "/:id/status",
  requirePermission("privacy.edit"),
  ah(async (req, res) => {
    const r = await prisma.privacyRequest.findUnique({ where: { id: uuidParam(req) } });
    if (!r) throw notFound("Request");
    const b = parseBody(z.object({ to: z.enum(["IN_PROGRESS", "COMPLETED", "REJECTED"]), resolution: z.string().trim().max(3000).default(""), notify: z.boolean().default(true) }), req);
    if (["COMPLETED", "REJECTED"].includes(r.status)) throw conflict("This request is closed");
    if (b.to !== "IN_PROGRESS" && !b.resolution) throw badRequest("Describe the outcome; it is sent to the requester");
    if (b.to === "COMPLETED" && r.status === "RECEIVED") throw conflict("The requester has not confirmed their identity");
    await prisma.privacyRequest.update({ where: { id: r.id }, data: { status: b.to, resolution: b.resolution || r.resolution, handledBy: req.auth!.user.id, ...(b.to !== "IN_PROGRESS" ? { completedAt: new Date() } : {}) } });
    await audit(req, "privacy.status", "privacy_request", r.id, { from: r.status, to: b.to });
    if (b.notify && b.to !== "IN_PROGRESS") {
      const lang = r.locale === "en" ? "en" : "nl";
      await queueEmail({ to: r.email, templateKey: "privacy.update", locale: lang, relatedType: "privacy_request", relatedId: r.id, idempotencyKey: `privacy:${r.id}:${b.to}`, vars: { reference: r.reference, typeLabel: TYPE_LABEL[r.type]![lang], statusLabel: STATUS_LABEL[b.to]![lang], resolution: b.resolution, actionUrl: "" } });
    }
    res.json({ ok: true });
  }),
);
