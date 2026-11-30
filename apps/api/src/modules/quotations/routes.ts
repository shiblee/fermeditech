// Quotations: admin (draft → approval → sent), portal and public-link acceptance, expiry job.
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { canTransition } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { env } from "../../core/env.js";
import { ah, AppError, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { assertCan, can, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { queueEmail } from "../../core/mail.js";
import { nextReference } from "../../core/reference.js";
import { portalScope } from "../devices/service.js";
import { computeTotals, eur, freezePdf, isExpired, newPublicToken, quotationLink, quotationPdf, quotationSettings, syncServiceRequest, type LineInput } from "./service.js";

export const adminQuotationsRouter = Router();
export const portalQuotationsRouter = Router();
export const publicQuotationsRouter = Router();

const SOURCES = ["SALES", "RENTAL", "SERVICE", "HOLIDAY", "TRAINING", "CONSULTATION"] as const;
const UNITS = ["PIECE", "HOUR", "DAY", "WEEK", "MONTH"] as const;
const OPEN = ["DRAFT", "PENDING_APPROVAL", "SENT"];

const line = z.object({
  productId: z.uuid().nullable().default(null),
  description: z.string().trim().min(1, "Describe the line").max(500),
  quantity: z.number().int().min(1).max(100_000),
  unitPriceCents: z.number().int().min(0).max(100_000_000),
  vatRateBp: z.number().int().min(0).max(10_000),
  discountBp: z.number().int().min(0).max(10_000).default(0),
  unit: z.enum(UNITS).default("PIECE"),
});

async function assertVatRates(lines: LineInput[]) {
  const allowed = new Set((await quotationSettings()).vatRates.map((r) => r.bp));
  const bad = lines.find((l) => !allowed.has(l.vatRateBp));
  if (bad) throw badRequest(`VAT rate ${bad.vatRateBp / 100}% is not configured (Settings → Quotations)`);
}

function sendPdf(res: Response, reference: string, version: number, pdf: Buffer) {
  res.set("Content-Type", "application/pdf");
  res.set("Content-Disposition", `inline; filename="${reference}${version > 1 ? `-v${version}` : ""}.pdf"`);
  res.set("Cache-Control", "private, no-store");
  res.send(pdf);
}

/* ───── Admin ───── */

adminQuotationsRouter.get(
  "/",
  requirePermission("quotations.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ status: z.string().max(30).optional(), state: z.enum(["open", "all"]).default("all"), customerId: z.uuid().optional(), sourceType: z.enum(SOURCES).optional(), sourceId: z.uuid().optional() }), req);
    const where = {
      ...(f.status ? { status: f.status } : f.state === "open" ? { status: { in: OPEN } } : {}),
      ...(f.customerId ? { customerId: f.customerId } : {}),
      ...(f.sourceType ? { sourceType: f.sourceType } : {}),
      ...(f.sourceId ? { sourceId: f.sourceId } : {}),
      ...(f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" as const } }, { title: { contains: f.q, mode: "insensitive" as const } }, { customer: { name: { contains: f.q, mode: "insensitive" as const } } }, { customer: { email: { contains: f.q, mode: "insensitive" as const } } }] } : {}),
    };
    const [total, rows, counts] = await Promise.all([
      prisma.quotation.count({ where }),
      prisma.quotation.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, include: { customer: { select: { id: true, name: true, email: true } } } }),
      prisma.quotation.groupBy({ by: ["status"], _count: true }),
    ]);
    res.json({
      ...paged(rows.map((q) => ({ id: q.id, reference: q.reference, version: q.version, title: q.title, status: q.status, sourceType: q.sourceType, totalCents: q.totalCents, validUntil: q.validUntil, sentAt: q.sentAt, createdAt: q.createdAt, customer: q.customer })), total, f.page, f.pageSize),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
    });
  }),
);

adminQuotationsRouter.get("/settings", requirePermission("quotations.view"), ah(async (_req, res) => { res.json(await quotationSettings()); }));

adminQuotationsRouter.post(
  "/",
  requirePermission("quotations.create"),
  ah(async (req, res) => {
    const b = parseBody(z.object({ customerId: z.uuid(), sourceType: z.enum(SOURCES).default("SALES"), sourceId: z.uuid().nullable().default(null), title: z.string().trim().max(160).default("") }), req);
    const customer = await prisma.customer.findUnique({ where: { id: b.customerId } });
    if (!customer) throw badRequest("Unknown customer");
    if (b.sourceType === "SERVICE" && b.sourceId && !(await prisma.serviceRequest.findFirst({ where: { id: b.sourceId, customerId: b.customerId } }))) throw badRequest("This service request belongs to another customer");
    if (b.sourceType === "RENTAL" && b.sourceId && !(await prisma.rentalBooking.findFirst({ where: { id: b.sourceId, customerId: b.customerId } }))) throw badRequest("This rental belongs to another customer");
    if (b.sourceType === "HOLIDAY" && b.sourceId && !(await prisma.holidayRequest.findFirst({ where: { id: b.sourceId, customerId: b.customerId } }))) throw badRequest("This holiday request belongs to another customer");
    const s = await quotationSettings();
    const q = await prisma.$transaction(async (tx) => {
      const reference = await nextReference(tx, "QUO");
      return tx.quotation.create({
        data: {
          reference, customerId: customer.id, sourceType: b.sourceType, sourceId: b.sourceId, status: "DRAFT", title: b.title, locale: customer.preferredLocale,
          validUntil: new Date(Date.now() + s.validityDays * 86_400_000), subtotalCents: 0, vatCents: 0, totalCents: 0, createdBy: req.auth!.user.id,
        },
      });
    });
    if (b.sourceType === "SERVICE" && b.sourceId) {
      // A service request waiting for a price moves to the quotation step.
      const sr = await prisma.serviceRequest.findUnique({ where: { id: b.sourceId } });
      if (sr && canTransition("serviceRequest", sr.status, "QUOTATION")) {
        await prisma.$transaction([
          prisma.serviceRequest.update({ where: { id: sr.id }, data: { status: "QUOTATION", respondedAt: sr.respondedAt ?? new Date() } }),
          prisma.serviceStatusHistory.create({ data: { serviceRequestId: sr.id, fromStatus: sr.status, toStatus: "QUOTATION", note: `Quotation ${q.reference} started`, isInternal: false, actorId: req.auth!.user.id } }),
        ]);
      }
    }
    await audit(req, "quotation.create", "quotation", q.id);
    res.status(201).json({ id: q.id, reference: q.reference });
  }),
);

async function loadQuotation(id: string) {
  const q = await prisma.quotation.findUnique({ where: { id }, include: { items: { orderBy: { sortOrder: "asc" } }, customer: { select: { id: true, name: true, email: true, phone: true, userId: true, preferredLocale: true } } } });
  if (!q) throw notFound("Quotation");
  return q;
}

adminQuotationsRouter.get(
  "/:id",
  requirePermission("quotations.view"),
  ah(async (req, res) => {
    const q = await loadQuotation(uuidParam(req));
    const userIds = [q.createdBy, q.approvedBy].filter(Boolean) as string[];
    const [users, versions, source] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } }),
      prisma.quotation.findMany({ where: { reference: { startsWith: q.reference.replace(/-V\d+$/, "") } }, select: { id: true, reference: true, version: true, status: true }, orderBy: { version: "asc" } }),
      q.sourceType === "SERVICE" && q.sourceId ? prisma.serviceRequest.findUnique({ where: { id: q.sourceId }, select: { id: true, reference: true, status: true, type: true } }) : null,
    ]);
    const name = (id: string | null) => { const u = users.find((x) => x.id === id); return u ? `${u.firstName} ${u.lastName}` : null; };
    res.json({
      ...q, publicToken: undefined, publicUrl: q.publicToken && q.status !== "DRAFT" ? quotationLink(q.publicToken) : null,
      createdByName: name(q.createdBy), approvedByName: name(q.approvedBy), versions, source,
      totals: computeTotals(q.items), expired: isExpired(q),
      can: { edit: can(req, "quotations.edit") && q.status === "DRAFT", approve: can(req, "quotations.approve"), transition: can(req, "quotations.transition") },
    });
  }),
);

adminQuotationsRouter.put(
  "/:id",
  requirePermission("quotations.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({
      title: z.string().trim().max(160),
      introText: z.string().trim().max(3000).default(""),
      internalNote: z.string().trim().max(3000).default(""),
      validUntil: z.iso.date(),
      locale: z.enum(["nl", "en"]),
      items: z.array(line).max(100),
    }), req);
    const q = await loadQuotation(id);
    if (q.status !== "DRAFT") throw conflict("Only draft quotations can be changed. Revise a sent quotation to create a new version.");
    if (new Date(b.validUntil) < new Date(new Date().toISOString().slice(0, 10))) throw badRequest("The validity date cannot be in the past");
    await assertVatRates(b.items);
    const totals = computeTotals(b.items);
    await prisma.$transaction([
      prisma.quotationItem.deleteMany({ where: { quotationId: id } }),
      prisma.quotationItem.createMany({ data: b.items.map((l, i) => ({ ...l, quotationId: id, sortOrder: i })) }),
      prisma.quotation.update({
        where: { id },
        data: { title: b.title, introText: b.introText || null, internalNote: b.internalNote || null, validUntil: new Date(b.validUntil), locale: b.locale, subtotalCents: totals.subtotalCents, discountCents: totals.discountCents, vatCents: totals.vatCents, totalCents: totals.totalCents },
      }),
    ]);
    await audit(req, "quotation.update", "quotation", id, { totalCents: totals.totalCents, lines: b.items.length });
    res.json({ ok: true, totals });
  }),
);

/** Workflow actions. Approve-and-send needs quotations.approve; sending freezes the PDF and e-mails the customer. */
adminQuotationsRouter.post(
  "/:id/transition",
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({ to: z.enum(["PENDING_APPROVAL", "DRAFT", "SENT", "ACCEPTED", "DECLINED", "REVISED"]), note: z.string().trim().max(1000).default(""), sendEmail: z.boolean().default(true) }), req);
    const q = await loadQuotation(id);
    if (!canTransition("quotation", q.status, b.to)) throw conflict(`A quotation cannot move from ${q.status} to ${b.to}`);
    // Drafting staff may submit for approval; approving & sending needs quotations.approve.
    assertCan(req, b.to === "SENT" ? "quotations.approve" : b.to === "PENDING_APPROVAL" ? "quotations.edit" : "quotations.transition");
    const actor = req.auth!.user.id;

    if (b.to === "PENDING_APPROVAL") {
      if (!q.items.length) throw badRequest("Add at least one line");
      if (!q.title.trim()) throw badRequest("Give the quotation a title");
      if (isExpired(q)) throw badRequest("The validity date has passed; set a new date first");
    }
    if ((b.to === "ACCEPTED" || b.to === "DECLINED") && !b.note) throw badRequest("Note how the customer let you know (e.g. by phone on …)");
    if (b.to === "ACCEPTED" && isExpired(q)) throw conflict("This quotation has expired. Revise it to send a new version.");

    if (b.to === "REVISED") {
      // The sent version is kept; a new draft version with the same reference is created.
      const draft = await prisma.$transaction(async (tx) => {
        await tx.quotation.update({ where: { id }, data: { status: "REVISED" } });
        const s = await quotationSettings();
        const copy = await tx.quotation.create({
          data: {
            reference: `${q.reference.replace(/-V\d+$/, "")}-V${q.version + 1}`, customerId: q.customerId, sourceType: q.sourceType, sourceId: q.sourceId, status: "DRAFT", title: q.title, introText: q.introText, internalNote: q.internalNote,
            locale: q.locale, validUntil: new Date(Date.now() + s.validityDays * 86_400_000), subtotalCents: q.subtotalCents, discountCents: q.discountCents, vatCents: q.vatCents, totalCents: q.totalCents,
            version: q.version + 1, parentId: q.id, createdBy: actor,
          },
        });
        await tx.quotationItem.createMany({ data: q.items.map(({ id: _i, quotationId: _q, ...l }) => ({ ...l, quotationId: copy.id })) });
        return copy;
      });
      await audit(req, "quotation.revise", "quotation", id, { newId: draft.id });
      res.json({ ok: true, id: draft.id });
      return;
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.quotation.update({
        where: { id },
        data: {
          status: b.to,
          ...(b.to === "SENT" ? { approvedBy: actor, sentAt: now, publicToken: q.publicToken ?? newPublicToken() } : {}),
          ...(b.to === "ACCEPTED" || b.to === "DECLINED" ? { decidedAt: now, decisionName: `Recorded by staff`, decisionNote: b.note } : {}),
        },
      });
      if (b.to === "SENT" || b.to === "ACCEPTED" || b.to === "DECLINED") await syncServiceRequest(tx, q, b.to, actor);
      return u;
    });
    if (b.to === "SENT") {
      await freezePdf(id, q.reference, q.version);
      if (b.sendEmail) {
        const user = q.customer.userId ? await prisma.user.findUnique({ where: { id: q.customer.userId } }) : null;
        const lang = updated.locale;
        await queueEmail({
          to: q.customer.email, templateKey: "quotation.sent", locale: lang, relatedType: "quotation", relatedId: id, idempotencyKey: `quotation:${id}:sent`,
          vars: {
            firstName: user?.firstName ?? q.customer.name.split(" ")[0] ?? q.customer.name, reference: q.reference, title: q.title, total: eur(q.totalCents, lang),
            validUntil: q.validUntil.toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric" }),
            actionUrl: user?.emailVerifiedAt ? `${env.WEB_ORIGIN}/portal/quotations/${id}` : quotationLink(updated.publicToken!),
          },
        });
        if (user) await prisma.notification.create({ data: { userId: user.id, kind: "quotation.sent", payload: { quotationId: id, reference: q.reference, title: q.title } } });
      }
    }
    await audit(req, "quotation.transition", "quotation", id, { from: q.status, to: b.to });
    res.json({ ok: true });
  }),
);

adminQuotationsRouter.get(
  "/:id/pdf",
  requirePermission("quotations.view"),
  ah(async (req, res) => {
    const q = await loadQuotation(uuidParam(req));
    sendPdf(res, q.reference, q.version, await quotationPdf(q));
  }),
);

/* ───── Customer decision (portal + public link) ───── */

const decisionSchema = z.object({
  decision: z.enum(["ACCEPTED", "DECLINED"]),
  name: z.string().trim().min(2, "Enter your name").max(120),
  note: z.string().trim().max(1000).default(""),
  agree: z.boolean().default(false),
});

async function decide(req: Request, q: { id: string; reference: string; status: string; validUntil: Date; sourceType: string; sourceId: string | null; createdBy: string | null; customer: { name: string } }) {
  // The quotation's state is checked before the form, so the customer learns why it cannot be answered.
  if (q.status !== "SENT") throw conflict(q.status === "REVISED" ? "This quotation has been replaced by a newer version." : "This quotation can no longer be answered.");
  if (isExpired(q)) throw new AppError(409, "EXPIRED", "This quotation has expired. Please contact us for a new one.");
  const b = parseBody(decisionSchema, req);
  if (b.decision === "ACCEPTED" && !b.agree) throw badRequest("Please confirm that you accept the quotation and its terms");
  const updated = await prisma.$transaction(async (tx) => {
    // Atomic: only the first answer counts.
    const r = await tx.quotation.updateMany({ where: { id: q.id, status: "SENT" }, data: { status: b.decision, decidedAt: new Date(), decisionName: b.name, decisionNote: b.note || null } });
    if (!r.count) throw conflict("This quotation has already been answered.");
    await syncServiceRequest(tx, q, b.decision, req.auth?.user.id ?? null);
    return r;
  });
  void updated;
  await audit(req, `quotation.${b.decision.toLowerCase()}`, "quotation", q.id, { name: b.name });
  // Tell the member of staff who prepared it.
  if (q.createdBy) {
    const staff = await prisma.user.findUnique({ where: { id: q.createdBy } });
    if (staff?.isActive) {
      await queueEmail({
        to: staff.email, templateKey: "quotation.decided", locale: staff.locale, relatedType: "quotation", relatedId: q.id, idempotencyKey: `quotation:${q.id}:decided`,
        vars: { firstName: staff.firstName, reference: q.reference, customerName: q.customer.name, decision: b.decision === "ACCEPTED" ? (staff.locale === "en" ? "accepted" : "geaccepteerd") : (staff.locale === "en" ? "declined" : "afgewezen"), note: b.note ? `"${b.note}" (${b.name})` : `(${b.name})`, actionUrl: `${env.WEB_ORIGIN}/admin/quotations/${q.id}` },
      });
    }
  }
}

/** What the customer sees: no internal note, creator or approver. */
function customerView(q: Awaited<ReturnType<typeof loadQuotation>>) {
  return {
    id: q.id, reference: q.reference, version: q.version, title: q.title, introText: q.introText, status: q.status, locale: q.locale,
    validUntil: q.validUntil, sentAt: q.sentAt, decidedAt: q.decidedAt, decisionName: q.decisionName, expired: isExpired(q),
    items: q.items.map((i) => ({ description: i.description, quantity: i.quantity, unit: i.unit, unitPriceCents: i.unitPriceCents, discountBp: i.discountBp, vatRateBp: i.vatRateBp })),
    totals: computeTotals(q.items), customerName: q.customer.name,
  };
}

const VISIBLE = ["SENT", "ACCEPTED", "DECLINED", "EXPIRED", "REVISED"];

portalQuotationsRouter.get(
  "/",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    const rows = s.customerId ? await prisma.quotation.findMany({ where: { customerId: s.customerId, status: { in: VISIBLE } }, orderBy: { sentAt: "desc" }, take: 100 }) : [];
    res.json({ items: rows.map((q) => ({ id: q.id, reference: q.reference, version: q.version, title: q.title, status: q.status, totalCents: q.totalCents, validUntil: q.validUntil, sentAt: q.sentAt, expired: isExpired(q) })) });
  }),
);

async function portalQuotation(req: Request) {
  const s = await portalScope(req.auth!.user.id);
  const q = await prisma.quotation.findUnique({ where: { id: uuidParam(req) }, include: { items: { orderBy: { sortOrder: "asc" } }, customer: { select: { id: true, name: true, email: true, phone: true, userId: true, preferredLocale: true } } } });
  if (!q || q.customerId !== s.customerId || !VISIBLE.includes(q.status)) throw notFound("Quotation");
  return q;
}

portalQuotationsRouter.get("/:id", ah(async (req, res) => { res.json(customerView(await portalQuotation(req))); }));
portalQuotationsRouter.get("/:id/pdf", ah(async (req, res) => { const q = await portalQuotation(req); sendPdf(res, q.reference, q.version, await quotationPdf(q)); }));
portalQuotationsRouter.post(
  "/:id/decision",
  ah(async (req, res) => {
    const q = await portalQuotation(req);
    await decide(req, q);
    res.json({ ok: true });
  }),
);

const publicLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false });
const TOKEN = /^[A-Za-z0-9_-]{24,64}$/;

async function publicQuotation(req: Request) {
  const token = String(req.params.token);
  if (!TOKEN.test(token)) throw notFound("Quotation");
  const q = await prisma.quotation.findUnique({ where: { publicToken: token }, include: { items: { orderBy: { sortOrder: "asc" } }, customer: { select: { id: true, name: true, email: true, phone: true, userId: true, preferredLocale: true } } } });
  if (!q || !VISIBLE.includes(q.status)) throw notFound("Quotation");
  return q;
}

publicQuotationsRouter.get("/:token", publicLimiter, ah(async (req, res) => { res.set("X-Robots-Tag", "noindex"); res.json(customerView(await publicQuotation(req))); }));
publicQuotationsRouter.get("/:token/pdf", publicLimiter, ah(async (req, res) => { const q = await publicQuotation(req); sendPdf(res, q.reference, q.version, await quotationPdf(q)); }));
publicQuotationsRouter.post(
  "/:token/decision",
  publicLimiter,
  ah(async (req, res) => {
    const q = await publicQuotation(req);
    await decide(req, q);
    res.json({ ok: true });
  }),
);

/* ───── Expiry job ───── */

export async function expireQuotations() {
  const today = new Date(new Date().toISOString().slice(0, 10));
  const due = await prisma.quotation.findMany({ where: { status: "SENT", validUntil: { lt: today } }, select: { id: true } });
  if (due.length) await prisma.quotation.updateMany({ where: { id: { in: due.map((d) => d.id) }, status: "SENT" }, data: { status: "EXPIRED" } });
  return due.length;
}
