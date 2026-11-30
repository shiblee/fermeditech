// Inquiries (spec §23): public submission + admin CRM (list, detail, workflow, notes, assignment).
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { canTransition } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { nextReference } from "../../core/reference.js";
import { enabledLocales } from "../languages/service.js";

export const publicInquiriesRouter = Router();
export const adminInquiriesRouter = Router();

const PUBLIC_TYPES = ["CONTACT", "PRODUCT_INFO", "SALES_QUOTE", "RENTAL", "MAINTENANCE", "TRAINING", "CONSULTATION"] as const;
const MIN_FILL_MS = 3000;

const submitLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many messages. Please try again later or call us." } } });

const optional = (max: number) => z.string().trim().max(max).default("");
const submission = z.object({
  type: z.enum(PUBLIC_TYPES).default("CONTACT"),
  firstName: optional(80),
  lastName: optional(80),
  email: z.email("Enter a valid e-mail address").max(200),
  phone: z.string().trim().max(40).regex(/^[+0-9 ()-]*$/, "Enter a valid phone number").default(""),
  organization: optional(160),
  address: optional(200),
  postalCode: optional(12),
  subject: z.string().trim().min(1, "Enter a subject").max(200),
  message: z.string().trim().min(1, "Enter your message").max(2000),
  productId: z.uuid().optional(),
  privacyAck: z.literal(true, { message: "Please confirm that you have read the privacy statement" }),
  locale: z.string().max(10),
  source: z.string().max(200).default("contact"),
  // Spam protection: honeypot must stay empty; the form must have been open for a few seconds.
  website: z.string().max(500).optional().default(""),
  startedAt: z.number().int(),
});

publicInquiriesRouter.post(
  "/",
  submitLimiter,
  ah(async (req, res) => {
    const parsed = submission.safeParse(req.body);
    if (!parsed.success) throw parsed.error;
    const b = parsed.data;
    if (b.website || Date.now() - b.startedAt < MIN_FILL_MS) {
      // Treat as spam but answer like a success so bots learn nothing.
      res.status(201).json({ reference: null });
      return;
    }
    const locale = (await enabledLocales()).includes(b.locale) ? b.locale : "nl";
    const name = [b.firstName, b.lastName].filter(Boolean).join(" ") || b.email;
    const created = await prisma.$transaction(async (tx) => {
      // One customer record per e-mail address (spec §23: prevent duplicate customers).
      const customer = await tx.customer.upsert({
        where: { email: b.email.toLowerCase() },
        create: { email: b.email.toLowerCase(), name, phone: b.phone || null, street: b.address || null, postalCode: b.postalCode || null, preferredLocale: locale },
        update: { phone: b.phone || undefined, preferredLocale: locale },
      });
      const reference = await nextReference(tx, "INQ");
      return tx.inquiry.create({
        data: {
          reference, type: b.type, source: b.source, status: "NEW", customerId: customer.id, subject: b.subject, message: b.message,
          productId: b.productId ?? null, locale, privacyAckAt: new Date(),
          payload: { firstName: b.firstName, lastName: b.lastName, phone: b.phone, organization: b.organization, address: b.address, postalCode: b.postalCode },
        },
      });
    });
    res.status(201).json({ reference: created.reference });
  }),
);

// ───── Admin ─────

adminInquiriesRouter.get(
  "/",
  requirePermission("inquiries.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ status: z.string().max(30).optional(), type: z.string().max(30).optional(), assigned: z.enum(["me", "none"]).optional() }), req);
    const where = {
      archivedAt: null,
      ...(f.status ? { status: f.status } : { status: { not: "SPAM" } }),
      ...(f.type ? { type: f.type as never } : {}),
      ...(f.assigned === "me" ? { assignedTo: req.auth!.user.id } : f.assigned === "none" ? { assignedTo: null } : {}),
      ...(f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" as const } }, { subject: { contains: f.q, mode: "insensitive" as const } }, { customer: { email: { contains: f.q, mode: "insensitive" as const } } }, { customer: { name: { contains: f.q, mode: "insensitive" as const } } }] } : {}),
    };
    const [total, rows, counts] = await Promise.all([
      prisma.inquiry.count({ where }),
      prisma.inquiry.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, include: { customer: { select: { name: true, email: true } } } }),
      prisma.inquiry.groupBy({ by: ["status"], _count: true, where: { archivedAt: null } }),
    ]);
    const staff = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.assignedTo).filter(Boolean) as string[] } }, select: { id: true, firstName: true, lastName: true } });
    res.json({
      ...paged(rows.map((r) => ({
        id: r.id, reference: r.reference, type: r.type, status: r.status, priority: r.priority, subject: r.subject, locale: r.locale, createdAt: r.createdAt,
        customer: r.customer, assignee: staff.find((s) => s.id === r.assignedTo) ?? null,
      })), total, f.page, f.pageSize),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    });
  }),
);

adminInquiriesRouter.get(
  "/:id",
  requirePermission("inquiries.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const i = await prisma.inquiry.findUnique({
      where: { id },
      include: { customer: true, notes: { orderBy: { createdAt: "desc" } } },
    });
    if (!i) throw notFound("Inquiry");
    const userIds = [...new Set([i.assignedTo, ...i.notes.map((n) => n.actorId)].filter(Boolean))] as string[];
    const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } });
    const name = (uid: string | null) => { const u = users.find((x) => x.id === uid); return u ? `${u.firstName} ${u.lastName}` : null; };
    const product = i.productId ? await prisma.productTranslation.findFirst({ where: { productId: i.productId, locale: "nl" } }) : null;
    const others = await prisma.inquiry.count({ where: { customerId: i.customerId, NOT: { id } } });
    const staff = await prisma.user.findMany({ where: { type: "STAFF", isActive: true, deletedAt: null }, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" } });
    await audit(req, "inquiry.view", "inquiry", id); // access to personal data is logged (spec §32)
    res.json({
      ...i,
      assignee: name(i.assignedTo),
      product: product ? { id: i.productId, name: product.name } : null,
      otherInquiries: others,
      staff,
      notes: i.notes.map((n) => ({ ...n, actor: name(n.actorId) })),
    });
  }),
);

adminInquiriesRouter.post(
  "/:id/transition",
  requirePermission("inquiries.transition"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { to, note } = parseBody(z.object({ to: z.string().max(30), note: z.string().trim().max(2000).default("") }), req);
    const i = await prisma.inquiry.findUnique({ where: { id } });
    if (!i) throw notFound("Inquiry");
    if (!canTransition("inquiry", i.status, to)) throw conflict(`An inquiry cannot move from ${i.status} to ${to}`);
    await prisma.$transaction([
      prisma.inquiry.update({ where: { id }, data: { status: to } }),
      prisma.inquiryNote.create({ data: { inquiryId: id, kind: "STATUS", body: `${i.status} → ${to}${note ? `: ${note}` : ""}`, actorId: req.auth!.user.id } }),
    ]);
    await audit(req, "inquiry.transition", "inquiry", id, { from: i.status, to });
    res.json({ ok: true });
  }),
);

adminInquiriesRouter.post(
  "/:id/notes",
  requirePermission("inquiries.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { body, kind } = parseBody(z.object({ body: z.string().trim().min(1).max(4000), kind: z.enum(["NOTE", "CALL", "EMAIL_OUT", "EMAIL_IN"]).default("NOTE") }), req);
    if (!(await prisma.inquiry.findUnique({ where: { id } }))) throw notFound("Inquiry");
    const n = await prisma.inquiryNote.create({ data: { inquiryId: id, kind, body, actorId: req.auth!.user.id } });
    await audit(req, "inquiry.note", "inquiry", id, { kind });
    res.status(201).json(n);
  }),
);

adminInquiriesRouter.put(
  "/:id",
  requirePermission("inquiries.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const body = parseBody(z.object({
      assignedTo: z.uuid().nullable(),
      priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]),
      followUpAt: z.iso.datetime().nullable(),
      tags: z.array(z.string().trim().min(1).max(30)).max(10),
    }), req);
    if (body.assignedTo && !(await prisma.user.findFirst({ where: { id: body.assignedTo, type: "STAFF", isActive: true } }))) throw badRequest("Unknown staff member");
    const before = await prisma.inquiry.findUnique({ where: { id } });
    if (!before) throw notFound("Inquiry");
    await prisma.inquiry.update({ where: { id }, data: { ...body, followUpAt: body.followUpAt ? new Date(body.followUpAt) : null } });
    await audit(req, "inquiry.update", "inquiry", id, { before: { assignedTo: before.assignedTo, priority: before.priority }, after: body });
    res.json({ ok: true });
  }),
);
