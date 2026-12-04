// Inquiries (spec §23): public submission + admin CRM (list, detail, workflow, notes, assignment).
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { canTransition } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, requirePermission } from "../../core/rbac.js";
import { createServiceRequest, perm, SERVICE_TYPES } from "../services/service.js";
import { quotationSettings } from "../quotations/service.js";
import { audit } from "../../core/audit.js";
import { nextReference } from "../../core/reference.js";
import { enabledLocales } from "../languages/service.js";
import { queueEmail } from "../../core/mail.js";
import { getSettingsMap } from "../settings/service.js";

export const publicInquiriesRouter = Router();
export const adminInquiriesRouter = Router();

const PUBLIC_TYPES = ["CONTACT", "PRODUCT_INFO", "SALES_QUOTE", "RENTAL", "MAINTENANCE", "TRAINING", "CONSULTATION"] as const;
const MIN_FILL_MS = 3000;

const submitLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many messages. Please try again later or call us." } } });

const optional = (max: number) => z.string().trim().max(max).default("");
const submission = z.object({
  type: z.enum(PUBLIC_TYPES).default("CONTACT"),
  /** Full name (contact form). firstName/lastName are still accepted from older forms. */
  name: optional(160),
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
  /** Older forms send a checkbox; the contact form shows a privacy notice instead (no consent needed to answer a question). */
  privacyAck: z.boolean().optional(),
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
    const fullName = b.name || [b.firstName, b.lastName].filter(Boolean).join(" ");
    const name = fullName || b.email;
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
          productId: b.productId ?? null, locale, privacyAckAt: new Date(), // when the privacy notice was shown with the form
          payload: { name: fullName, firstName: b.firstName, lastName: b.lastName, phone: b.phone, organization: b.organization, address: b.address, postalCode: b.postalCode },
        },
      });
    });
    // Acknowledgement to the sender. The message itself is not repeated, so the form cannot be used to
    // send arbitrary text to someone else's address.
    const contact = (await getSettingsMap(["business.contact"]))["business.contact"] ?? {};
    await queueEmail({
      to: b.email, templateKey: "inquiry.received", locale, relatedType: "inquiry", relatedId: created.id, idempotencyKey: `inquiry.received:${created.id}`,
      vars: { name: fullName || (locale === "nl" ? "heer/mevrouw" : "Sir or Madam"), reference: created.reference, subject: b.subject, supportPhone: String(contact.customerServicePhone ?? ""), emergencyPhone: String(contact.emergencyPhone ?? "") },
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

/* ───── Conversion (spec §23): an inquiry becomes a service request or a draft quotation ───── */

adminInquiriesRouter.post(
  "/:id/convert",
  requirePermission("inquiries.transition"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({ to: z.enum(["SERVICE", "QUOTATION"]), serviceType: z.enum(SERVICE_TYPES).default("MAINTENANCE") }), req);
    const i = await prisma.inquiry.findUnique({ where: { id }, include: { customer: true } });
    if (!i) throw notFound("Inquiry");
    if (!["NEW", "IN_PROGRESS", "AWAITING_CUSTOMER"].includes(i.status)) throw conflict("Only open inquiries can be converted");
    assertCan(req, b.to === "SERVICE" ? perm(b.serviceType, "create") : "quotations.create");
    if (b.to === "SERVICE" && (await prisma.serviceRequest.findUnique({ where: { inquiryId: id } }))) throw conflict("This inquiry has already been converted to a service request");
    const p = (i.payload ?? {}) as Record<string, string>;
    const actor = req.auth!.user.id;
    const result = await prisma.$transaction(async (tx) => {
      let target: { id: string; reference: string; path: string };
      if (b.to === "SERVICE") {
        const sr = await createServiceRequest(tx, {
          type: b.serviceType, customerId: i.customerId, deviceId: null, manufacturerName: null, modelName: null, serialNumber: null,
          issueDescription: [i.subject, i.message].filter(Boolean).join("\n\n") || "—",
          serviceLocation: { name: i.customer.name, organization: p.organization ?? "", street: p.address ?? i.customer.street ?? "", postalCode: p.postalCode ?? i.customer.postalCode ?? "", city: i.customer.city ?? "", phone: p.phone ?? i.customer.phone ?? "" },
          preferredDate: null, locale: i.locale, actorId: actor, source: `inquiry ${i.reference}`,
        });
        await tx.serviceRequest.update({ where: { id: sr.id }, data: { inquiryId: id } });
        target = { id: sr.id, reference: sr.reference, path: `/admin/service/${sr.id}` };
      } else {
        const s = await quotationSettings();
        const q = await tx.quotation.create({
          data: {
            reference: await nextReference(tx, "QUO"), customerId: i.customerId, status: "DRAFT", title: i.subject ?? "", locale: i.locale,
            sourceType: i.type === "CONSULTATION" ? "CONSULTATION" : i.type === "RENTAL" ? "RENTAL" : "SALES", sourceId: null,
            introText: null, internalNote: `From inquiry ${i.reference}:\n${i.message ?? ""}`.slice(0, 3000),
            validUntil: new Date(Date.now() + s.validityDays * 86_400_000), subtotalCents: 0, vatCents: 0, totalCents: 0, createdBy: actor,
          },
        });
        if (i.productId) {
          const name = (await tx.productTranslation.findFirst({ where: { productId: i.productId, locale: i.locale } }))?.name ?? "";
          await tx.quotationItem.create({ data: { quotationId: q.id, productId: i.productId, description: name || "Product", quantity: 1, unitPriceCents: 0, vatRateBp: s.defaultVatBp } });
        }
        target = { id: q.id, reference: q.reference, path: `/admin/quotations/${q.id}` };
      }
      if (i.status === "NEW" || i.status === "AWAITING_CUSTOMER") {
        await tx.inquiry.update({ where: { id }, data: { status: "IN_PROGRESS" } });
        await tx.inquiryNote.create({ data: { inquiryId: id, kind: "STATUS", body: `${i.status} → IN_PROGRESS`, actorId: actor } });
      }
      await tx.inquiry.update({ where: { id }, data: { status: "CONVERTED", assignedTo: i.assignedTo ?? actor } });
      await tx.inquiryNote.create({ data: { inquiryId: id, kind: "STATUS", body: `IN_PROGRESS → CONVERTED: ${target.reference}`, actorId: actor } });
      return target;
    });
    await audit(req, "inquiry.convert", "inquiry", id, { to: b.to, target: result.reference });
    res.status(201).json(result);
  }),
);
