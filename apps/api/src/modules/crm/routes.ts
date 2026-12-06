// Inquiries: messages from the website contact form. Admins see the list and the message, and set a status.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { contactOf, contactSearch, greetingName } from "../../core/contact.js";
import { prisma } from "../../core/db.js";
import { ah, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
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
  message: z.string().trim().min(1, "Enter your message").min(5, "Enter at least 5 characters").max(2000),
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
      const reference = await nextReference(tx, "INQ");
      return tx.inquiry.create({
        data: {
          reference, type: b.type, source: b.source, status: "NEW", contactName: name, contactEmail: b.email.toLowerCase(), contactPhone: b.phone || null,
          contactAddress: b.address || b.postalCode ? { street: b.address || undefined, postalCode: b.postalCode || undefined } : undefined, subject: b.subject, message: b.message,
          productId: b.productId ?? null, locale, privacyAckAt: new Date(), // submission time; the privacy statement is linked in the site footer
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
    const f = parseQuery(pagination.extend({ status: z.string().max(30).optional(), group: z.enum(["contact", "advice"]).default("contact") }), req);
    // Tailored advice requests (the advice form, type CONSULTATION) have their own admin section; Contact shows the rest.
    const byGroup = f.group === "advice" ? { type: "CONSULTATION" as const } : { type: { not: "CONSULTATION" as const } };
    const where = {
      archivedAt: null,
      ...byGroup,
      ...(f.status ? { status: f.status } : { status: { notIn: ["SPAM", "INVALID"] } }),
      ...(f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" as const } }, { subject: { contains: f.q, mode: "insensitive" as const } }, ...contactSearch(f.q)] } : {}),
    };
    const [total, rows, counts] = await Promise.all([
      prisma.inquiry.count({ where }),
      prisma.inquiry.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
      prisma.inquiry.groupBy({ by: ["status"], _count: true, where: { archivedAt: null, ...byGroup } }),
    ]);
    res.json({
      ...paged(rows.map((r) => ({
        id: r.id, reference: r.reference, status: r.status, subject: r.subject, locale: r.locale, createdAt: r.createdAt, contact: contactOf(r),
      })), total, f.page, f.pageSize),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    });
  }),
);

export const INQUIRY_STATUSES = ["NEW", "RESOLVED", "CLOSED", "SPAM", "INVALID"] as const;

adminInquiriesRouter.get(
  "/:id",
  requirePermission("inquiries.view"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const i = await prisma.inquiry.findUnique({
      where: { id },
      include: { notes: { where: { kind: "STATUS" }, orderBy: { createdAt: "asc" } } },
    });
    if (!i) throw notFound("Inquiry");
    const actorIds = [...new Set(i.notes.map((n) => n.actorId).filter(Boolean))] as string[];
    const actors = await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } });
    // Status notes are stored as "FROM → TO", followed by ": note" when the admin wrote one. A note without a
    // status change is stored as "X → X: note". isInternal is false when the update was e-mailed to the sender.
    const history = i.notes.map((n) => {
      const m = /^([A-Z_]+) → ([A-Z_]+)(?:: ([\s\S]*))?$/.exec(n.body);
      const a = actors.find((x) => x.id === n.actorId);
      return { id: n.id, from: m?.[1] ?? null, to: m?.[2] ?? null, note: m?.[3] || null, notified: !n.isInternal, at: n.createdAt, by: a ? a.name.trim() : null };
    }).filter((h) => h.to);
    const product = i.productId ? await prisma.productTranslation.findFirst({ where: { productId: i.productId, locale: "nl" } }) : null;
    await audit(req, "inquiry.view", "inquiry", id); // access to personal data is logged (spec §32)
    res.json({
      id: i.id, reference: i.reference, type: i.type, status: i.status, subject: i.subject, message: i.message, locale: i.locale, source: i.source,
      createdAt: i.createdAt, updatedAt: i.updatedAt, payload: i.payload, contact: { ...contactOf(i), address: i.contactAddress },
      product: product ? { id: i.productId, name: product.name } : null,
      history,
    });
  }),
);

const INQUIRY_STATUS_TEXT: Record<string, { nl: string; en: string }> = {
  NEW: { nl: "Nieuw", en: "New" }, RESOLVED: { nl: "Afgehandeld", en: "Resolved" }, CLOSED: { nl: "Gesloten", en: "Closed" },
  SPAM: { nl: "Spam", en: "Spam" }, INVALID: { nl: "Ongeldig", en: "Invalid" },
};

/**
 * The only thing an admin changes on an inquiry: its status. The admin may add a note; with notifyCustomer the
 * sender gets the new status (and the note) by e-mail. Every change and note is kept in the status history.
 */
adminInquiriesRouter.put(
  "/:id/status",
  requirePermission("inquiries.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({
      status: z.enum(INQUIRY_STATUSES),
      note: z.string().trim().max(2000).default(""),
      notifyCustomer: z.boolean().default(false),
    }), req);
    const i = await prisma.inquiry.findUnique({ where: { id } });
    if (!i) throw notFound("Inquiry");
    if (i.status === b.status && !b.note) { res.json({ ok: true }); return; } // nothing to record
    const now = new Date();
    await prisma.$transaction([
      prisma.inquiry.update({ where: { id }, data: { status: b.status } }),
      prisma.inquiryNote.create({ data: { inquiryId: id, kind: "STATUS", body: `${i.status} → ${b.status}${b.note ? `: ${b.note}` : ""}`, isInternal: !b.notifyCustomer, actorId: req.auth!.user.id, createdAt: now } }),
    ]);
    await audit(req, "inquiry.status", "inquiry", id, { from: i.status, to: b.status, notified: b.notifyCustomer });
    if (b.notifyCustomer) {
      const locale = i.locale === "en" ? "en" : "nl";
      const p = (i.payload ?? {}) as Record<string, string>;
      const name = p.name || [p.firstName, p.lastName].filter(Boolean).join(" ") || greetingName(i);
      await queueEmail({
        to: i.contactEmail, templateKey: "inquiry.update", locale, relatedType: "inquiry", relatedId: id, idempotencyKey: `inquiry:${id}:${b.status}:${now.getTime()}`,
        vars: { name: name || (locale === "nl" ? "heer/mevrouw" : "Sir or Madam"), reference: i.reference, subject: i.subject ?? "", statusLabel: INQUIRY_STATUS_TEXT[b.status]![locale], note: b.note },
      });
    }
    res.json({ ok: true });
  }),
);
