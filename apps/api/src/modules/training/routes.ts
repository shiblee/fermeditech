// Training (spec §15): public catalogue and booking, portal, admin courses/sessions/attendance/certificates.
import { Router, type Request } from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { canTransition, slugify } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, AppError, badRequest, conflict, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { nextReference } from "../../core/reference.js";
import { privateDir } from "../../core/storage.js";
import { enabledLocales } from "../languages/service.js";
import { getSettingsMap } from "../settings/service.js";
import { portalScope } from "../devices/service.js";
import { issueCertificate, lockSession, notifyBooking, renderCertificatePdf, seatsTaken, verifyUrl } from "./service.js";

export const publicTrainingRouter = Router();
export const portalTrainingRouter = Router();
export const adminTrainingRouter = Router();

const FORMATS = ["CLASSROOM", "ON_SITE", "ONLINE"] as const;
const limiter = rateLimit({ windowMs: 10 * 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many requests. Please call us instead." } } });
const loc = (req: Request) => (req.query.locale === "en" ? "en" : "nl");

/* ───── Public ───── */

publicTrainingRouter.get(
  "/courses",
  ah(async (req, res) => {
    const locale = loc(req);
    const courses = await prisma.trainingCourse.findMany({
      where: { isPublished: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: { translations: true, sessions: { where: { status: "SCHEDULED", isPrivate: false, startsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, take: 12 } },
    });
    const out = [];
    for (const c of courses) {
      const t = c.translations.find((x) => x.locale === locale) ?? c.translations[0];
      if (!t) continue;
      out.push({
        id: c.id, slug: t.slug, title: t.title, description: t.description, audience: t.audience, objectives: (t.objectives as string[] | null) ?? [],
        format: c.format, durationMins: c.durationMins, priceCents: c.priceCents, vatRateBp: c.vatRateBp, onSiteAvailable: c.onSiteAvailable, certificateValidityMonths: c.certificateValidityMonths,
        sessions: await Promise.all(c.sessions.map(async (s) => ({
          id: s.id, startsAt: s.startsAt, endsAt: s.endsAt, location: s.location, language: s.language,
          seatsLeft: s.capacity === null ? null : Math.max(0, s.capacity - (await seatsTaken(prisma, s.id))),
        }))),
      });
    }
    res.set("Cache-Control", "public, max-age=60");
    res.json({ items: out });
  }),
);

const bookingSchema = z.object({
  sessionId: z.uuid().optional(),
  courseId: z.uuid().optional(), // on-site request
  preferredDates: z.string().trim().max(300).default(""),
  participants: z.array(z.object({ name: z.string().trim().min(1, "Enter the participant's name").max(120), email: z.union([z.literal(""), z.email()]).default(""), role: z.string().trim().max(120).default("") })).min(1, "Add at least one participant").max(30),
  organization: z.string().trim().max(160).default(""),
  firstName: z.string().trim().min(1, "Enter your first name").max(80),
  lastName: z.string().trim().min(1, "Enter your last name").max(80),
  email: z.email("Enter a valid e-mail address").max(200),
  phone: z.string().trim().min(6, "Enter a phone number").max(40).regex(/^[+0-9 ()-]*$/),
  notes: z.string().trim().max(2000).default(""),
  locale: z.string().max(10),
  privacyAck: z.literal(true, { message: "Please confirm that you have read the privacy statement" }),
  website: z.string().max(500).optional().default(""),
  startedAt: z.number().int(),
});

publicTrainingRouter.post(
  "/bookings",
  limiter,
  ah(async (req, res) => {
    if (!(await getSettingsMap(["features"])).features?.trainingBookings) throw new AppError(403, "FEATURE_DISABLED", "Online training bookings are not available. Please contact us.");
    const b = bookingSchema.parse(req.body);
    if (b.website || Date.now() - b.startedAt < 3000) { res.status(201).json({ reference: null }); return; }
    if (!b.sessionId && !b.courseId) throw badRequest("Choose a session or request an on-site training");
    const locale = (await enabledLocales()).includes(b.locale) ? b.locale : "nl";
    const session = b.sessionId ? await prisma.trainingSession.findFirst({ where: { id: b.sessionId, status: "SCHEDULED", isPrivate: false, startsAt: { gt: new Date() }, course: { isPublished: true } } }) : null;
    if (b.sessionId && !session) throw conflict("This session is no longer available. Please choose another date.");
    if (!session && !(await prisma.trainingCourse.findFirst({ where: { id: b.courseId, isPublished: true, onSiteAvailable: true } }))) throw badRequest("This training cannot be requested on site");
    const email = b.email.toLowerCase();
    const booking = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({
        where: { email },
        create: { email, name: `${b.firstName} ${b.lastName}`, phone: b.phone, preferredLocale: locale },
        update: { phone: b.phone, preferredLocale: locale },
      });
      let status = "REQUESTED";
      if (session) {
        await lockSession(tx, session.id);
        const taken = await seatsTaken(tx, session.id);
        status = session.capacity === null || taken + b.participants.length <= session.capacity ? "CONFIRMED" : "WAITLISTED";
      }
      return tx.trainingBooking.create({
        data: {
          reference: await nextReference(tx, "TRN"), customerId: customer.id, sessionId: session?.id ?? null, courseId: session ? session.courseId : b.courseId!, status,
          kind: session ? "SESSION" : "ON_SITE", organizationName: b.organization || null, preferredDates: b.preferredDates || null, notes: b.notes || null, locale, privacyAckAt: new Date(),
          participants: { create: b.participants.map((p) => ({ name: p.name, email: p.email || null, role: p.role || null })) },
        },
      });
    });
    await notifyBooking(booking.id, booking.status, "", `training:${booking.id}:created`);
    res.status(201).json({ reference: booking.reference, status: booking.status });
  }),
);

/** Public certificate verification: who, which training, valid or not. Nothing else. */
publicTrainingRouter.get(
  "/certificates/:token",
  rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false }),
  ah(async (req, res) => {
    const token = String(req.params.token);
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw notFound("Certificate");
    const c = await prisma.trainingCertificate.findUnique({ where: { verifyToken: token }, include: { participant: { include: { booking: { include: { session: { include: { course: { include: { translations: true } } } } } } } } } });
    if (!c) throw notFound("Certificate");
    const s = c.participant.booking.session!;
    const t = s.course.translations.find((x) => x.locale === loc(req)) ?? s.course.translations[0];
    res.set("X-Robots-Tag", "noindex");
    res.json({
      number: c.number, name: c.participant.name, course: t?.title ?? "", completedOn: s.endsAt, issuedAt: c.issuedAt, validUntil: c.validUntil,
      status: c.revokedAt ? "REVOKED" : c.validUntil && c.validUntil < new Date() ? "EXPIRED" : "VALID",
    });
  }),
);

/* ───── Portal ───── */

portalTrainingRouter.get(
  "/",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    const locale = req.auth!.user.locale;
    const rows = s.customerId ? await prisma.trainingBooking.findMany({
      where: { customerId: s.customerId }, orderBy: { createdAt: "desc" },
      include: { session: true, participants: { include: { certificate: true } } },
    }) : [];
    const courseIds = [...new Set(rows.map((r) => r.session?.courseId ?? r.courseId).filter(Boolean))] as string[];
    const tr = await prisma.trainingTranslation.findMany({ where: { courseId: { in: courseIds } } });
    const title = (id: string | null | undefined) => (tr.find((t) => t.courseId === id && t.locale === locale) ?? tr.find((t) => t.courseId === id))?.title ?? "";
    res.json({
      items: rows.map((b) => ({
        id: b.id, reference: b.reference, status: b.status, kind: b.kind, course: title(b.session?.courseId ?? b.courseId),
        session: b.session ? { startsAt: b.session.startsAt, endsAt: b.session.endsAt, location: b.session.location } : null,
        participants: b.participants.map((p) => ({ id: p.id, name: p.name, attended: Boolean(p.attendedAt), passed: Boolean(p.passedAt), certificate: p.certificate && !p.certificate.revokedAt ? { id: p.certificate.id, number: p.certificate.number, validUntil: p.certificate.validUntil, verifyUrl: verifyUrl(p.certificate.verifyToken) } : null })),
        canCancel: ["REQUESTED", "WAITLISTED", "CONFIRMED"].includes(b.status) && (!b.session || b.session.startsAt.getTime() - Date.now() > 2 * 86_400_000),
      })),
    });
  }),
);

portalTrainingRouter.get(
  "/certificates/:id",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    const c = await prisma.trainingCertificate.findUnique({ where: { id: uuidParam(req) }, include: { participant: { include: { booking: true } } } });
    if (!c || c.revokedAt || c.participant.booking.customerId !== s.customerId) throw notFound("Certificate");
    const key = c.fileKey ?? (await renderCertificatePdf(c.id));
    res.set("Content-Type", "application/pdf");
    res.set("Content-Disposition", `inline; filename="${c.number}.pdf"`);
    res.set("Cache-Control", "private, no-store");
    res.send(await readFile(path.join(privateDir, key)));
  }),
);

portalTrainingRouter.post(
  "/:id/cancel",
  ah(async (req, res) => {
    const s = await portalScope(req.auth!.user.id);
    const b = await prisma.trainingBooking.findUnique({ where: { id: uuidParam(req) }, include: { session: true } });
    if (!b || b.customerId !== s.customerId) throw notFound("Booking");
    if (!["REQUESTED", "WAITLISTED", "CONFIRMED"].includes(b.status)) throw conflict("This booking can no longer be cancelled");
    if (b.session && b.session.startsAt.getTime() - Date.now() <= 2 * 86_400_000) throw conflict("Less than 2 days before the training: please call us to cancel");
    await prisma.trainingBooking.update({ where: { id: b.id }, data: { status: "CANCELLED" } });
    await audit(req, "portal.training_cancel", "training_booking", b.id);
    res.json({ ok: true });
  }),
);

/* ───── Admin: courses & trainers ───── */

const courseInput = z.object({
  category: z.string().trim().min(1).max(80),
  format: z.enum(FORMATS),
  durationMins: z.number().int().min(15).max(10_000).nullable(),
  priceCents: z.number().int().min(0).max(10_000_000).nullable(),
  vatRateBp: z.number().int().min(0).max(10_000).default(2100),
  certificateValidityMonths: z.number().int().min(1).max(120).nullable(),
  onSiteAvailable: z.boolean(),
  isPublished: z.boolean(),
  sortOrder: z.number().int().default(0),
  translations: z.array(z.object({
    locale: z.enum(["nl", "en"]), title: z.string().trim().min(1).max(160), slug: z.string().trim().max(160).default(""),
    description: z.string().trim().max(5000).default(""), audience: z.string().trim().max(500).default(""),
    objectives: z.array(z.string().trim().min(1).max(300)).max(15).default([]), certificateText: z.string().trim().max(500).default(""),
  })).min(1),
});

async function saveTranslations(courseId: string, trs: z.infer<typeof courseInput>["translations"]) {
  for (const t of trs) {
    const slug = slugify(t.slug || t.title);
    const clash = await prisma.trainingTranslation.findFirst({ where: { locale: t.locale, slug, NOT: { courseId } } });
    if (clash) throw conflict(`Another training already uses the address “${slug}” (${t.locale.toUpperCase()})`);
    const data = { title: t.title, slug, description: t.description || null, audience: t.audience || null, objectives: t.objectives, certificateText: t.certificateText || null };
    await prisma.trainingTranslation.upsert({ where: { courseId_locale: { courseId, locale: t.locale } }, create: { courseId, locale: t.locale, ...data }, update: data });
  }
}

adminTrainingRouter.get("/courses", requirePermission("training.view"), ah(async (_req, res) => {
  const courses = await prisma.trainingCourse.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], include: { translations: true, _count: { select: { sessions: true } } } });
  res.json({ items: courses });
}));
adminTrainingRouter.get("/courses/:id", requirePermission("training.view"), ah(async (req, res) => {
  const c = await prisma.trainingCourse.findUnique({ where: { id: uuidParam(req) }, include: { translations: true } });
  if (!c) throw notFound("Training");
  res.json(c);
}));
adminTrainingRouter.post("/courses", requirePermission("training.create"), ah(async (req, res) => {
  const { translations, ...b } = parseBody(courseInput, req);
  const c = await prisma.trainingCourse.create({ data: b });
  await saveTranslations(c.id, translations);
  await audit(req, "training.course_create", "training_course", c.id);
  res.status(201).json({ id: c.id });
}));
adminTrainingRouter.put("/courses/:id", requirePermission("training.edit"), ah(async (req, res) => {
  const id = uuidParam(req);
  const { translations, ...b } = parseBody(courseInput, req);
  if (b.isPublished && !translations.some((t) => t.description)) throw badRequest("Add a description before publishing");
  await prisma.trainingCourse.update({ where: { id }, data: b });
  await saveTranslations(id, translations);
  await audit(req, "training.course_update", "training_course", id);
  res.json({ ok: true });
}));

adminTrainingRouter.get("/trainers", requirePermission("training.view"), ah(async (_req, res) => {
  res.json({ items: await prisma.trainer.findMany({ orderBy: { name: "asc" } }) });
}));
adminTrainingRouter.post("/trainers", requirePermission("training.create"), ah(async (req, res) => {
  const b = parseBody(z.object({ name: z.string().trim().min(1).max(120), isActive: z.boolean().default(true) }), req);
  res.status(201).json(await prisma.trainer.create({ data: b }));
}));
adminTrainingRouter.put("/trainers/:id", requirePermission("training.edit"), ah(async (req, res) => {
  const b = parseBody(z.object({ name: z.string().trim().min(1).max(120), isActive: z.boolean() }), req);
  await prisma.trainer.update({ where: { id: uuidParam(req) }, data: b });
  res.json({ ok: true });
}));

/* ───── Admin: sessions ───── */

const sessionInput = z.object({
  courseId: z.uuid(), trainerId: z.uuid().nullable().default(null), startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }),
  location: z.string().trim().max(200).default(""), capacity: z.number().int().min(1).max(500).nullable(), language: z.enum(["nl", "en"]).default("nl"),
  isPrivate: z.boolean().default(false), notes: z.string().trim().max(2000).default(""),
});

adminTrainingRouter.get(
  "/sessions",
  requirePermission("training.view"),
  ah(async (req, res) => {
    const f = parseQuery(z.object({ view: z.enum(["upcoming", "past", "all"]).default("upcoming"), courseId: z.uuid().optional() }), req);
    const now = new Date();
    const sessions = await prisma.trainingSession.findMany({
      where: { ...(f.view === "upcoming" ? { endsAt: { gte: now } } : f.view === "past" ? { endsAt: { lt: now } } : {}), ...(f.courseId ? { courseId: f.courseId } : {}) },
      orderBy: { startsAt: f.view === "past" ? "desc" : "asc" }, take: 200,
      include: { course: { include: { translations: { where: { locale: "nl" } } } }, trainer: true, bookings: { include: { _count: { select: { participants: true } } } } },
    });
    res.json({
      items: sessions.map((s) => ({
        id: s.id, course: s.course.translations[0]?.title ?? "", courseId: s.courseId, startsAt: s.startsAt, endsAt: s.endsAt, location: s.location, capacity: s.capacity, language: s.language,
        status: s.status, isPrivate: s.isPrivate, trainer: s.trainer?.name ?? null,
        confirmed: s.bookings.filter((b) => b.status === "CONFIRMED" || b.status === "COMPLETED").reduce((n, b) => n + b._count.participants, 0),
        waitlisted: s.bookings.filter((b) => b.status === "WAITLISTED").reduce((n, b) => n + b._count.participants, 0),
      })),
    });
  }),
);

adminTrainingRouter.post("/sessions", requirePermission("training.create"), ah(async (req, res) => {
  const b = parseBody(sessionInput, req);
  if (new Date(b.endsAt) <= new Date(b.startsAt)) throw badRequest("The end must be after the start");
  const s = await prisma.trainingSession.create({ data: { ...b, startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt), location: b.location || null, notes: b.notes || null } });
  await audit(req, "training.session_create", "training_session", s.id);
  res.status(201).json({ id: s.id });
}));

adminTrainingRouter.get(
  "/sessions/:id",
  requirePermission("training.view"),
  ah(async (req, res) => {
    const s = await prisma.trainingSession.findUnique({
      where: { id: uuidParam(req) },
      include: { course: { include: { translations: true } }, trainer: true, bookings: { orderBy: { createdAt: "asc" }, include: { customer: { select: { id: true, name: true, email: true, phone: true } }, participants: { include: { certificate: true } } } } },
    });
    if (!s) throw notFound("Session");
    const trainers = await prisma.trainer.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });
    res.json({ ...s, seatsTaken: await seatsTaken(prisma, s.id), trainers });
  }),
);

adminTrainingRouter.put("/sessions/:id", requirePermission("training.edit"), ah(async (req, res) => {
  const id = uuidParam(req);
  const b = parseBody(sessionInput, req);
  const taken = await seatsTaken(prisma, id);
  if (b.capacity !== null && b.capacity < taken) throw conflict(`${taken} seats are already confirmed`);
  await prisma.trainingSession.update({ where: { id }, data: { ...b, startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt), location: b.location || null, notes: b.notes || null } });
  await audit(req, "training.session_update", "training_session", id);
  res.json({ ok: true });
}));

/** Session status: cancel (bookings cancelled and informed) or complete (confirmed bookings completed). */
adminTrainingRouter.post("/sessions/:id/status", requirePermission("training.transition"), ah(async (req, res) => {
  const id = uuidParam(req);
  const { status, note } = parseBody(z.object({ status: z.enum(["CANCELLED", "COMPLETED"]), note: z.string().trim().max(1000).default("") }), req);
  const s = await prisma.trainingSession.findUnique({ where: { id }, include: { bookings: true } });
  if (!s || s.status !== "SCHEDULED") throw conflict("Only scheduled sessions can be changed");
  if (status === "COMPLETED" && s.endsAt > new Date()) throw conflict("The session has not ended yet");
  if (status === "CANCELLED" && !note) throw badRequest("Explain the cancellation (sent to the participants' contacts)");
  const affected = s.bookings.filter((b) => (status === "CANCELLED" ? ["REQUESTED", "WAITLISTED", "CONFIRMED"] : ["CONFIRMED"]).includes(b.status));
  await prisma.$transaction([
    prisma.trainingSession.update({ where: { id }, data: { status } }),
    prisma.trainingBooking.updateMany({ where: { id: { in: affected.map((b) => b.id) } }, data: { status: status === "CANCELLED" ? "CANCELLED" : "COMPLETED" } }),
  ]);
  await audit(req, `training.session_${status.toLowerCase()}`, "training_session", id);
  if (status === "CANCELLED") for (const b of affected) await notifyBooking(b.id, "CANCELLED", note, `training:${b.id}:session-cancelled`);
  res.json({ ok: true, affected: affected.length });
}));

/* ───── Admin: bookings ───── */

adminTrainingRouter.get(
  "/bookings",
  requirePermission("training.view"),
  ah(async (req, res) => {
    const f = parseQuery(pagination.extend({ status: z.string().max(20).optional(), kind: z.enum(["SESSION", "ON_SITE"]).optional() }), req);
    const where = { ...(f.status ? { status: f.status } : {}), ...(f.kind ? { kind: f.kind } : {}), ...(f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" as const } }, { customer: { name: { contains: f.q, mode: "insensitive" as const } } }, { organizationName: { contains: f.q, mode: "insensitive" as const } }] } : {}) };
    const [total, rows] = await Promise.all([
      prisma.trainingBooking.count({ where }),
      prisma.trainingBooking.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize, include: { customer: { select: { id: true, name: true, email: true } }, session: true, _count: { select: { participants: true } } } }),
    ]);
    const courseIds = [...new Set(rows.map((r) => r.session?.courseId ?? r.courseId).filter(Boolean))] as string[];
    const tr = await prisma.trainingTranslation.findMany({ where: { courseId: { in: courseIds }, locale: "nl" } });
    res.json(paged(rows.map((b) => ({ id: b.id, reference: b.reference, status: b.status, kind: b.kind, customer: b.customer, organizationName: b.organizationName, participants: b._count.participants, course: tr.find((t) => t.courseId === (b.session?.courseId ?? b.courseId))?.title ?? "", sessionId: b.sessionId, startsAt: b.session?.startsAt ?? null, preferredDates: b.preferredDates, createdAt: b.createdAt })), total, f.page, f.pageSize));
  }),
);

adminTrainingRouter.post(
  "/bookings/:id/transition",
  requirePermission("training.transition"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({ to: z.enum(["CONFIRMED", "WAITLISTED", "CANCELLED", "COMPLETED"]), sessionId: z.uuid().optional(), note: z.string().trim().max(1000).default(""), notifyCustomer: z.boolean().default(true) }), req);
    const booking = await prisma.trainingBooking.findUnique({ where: { id }, include: { _count: { select: { participants: true } } } });
    if (!booking) throw notFound("Booking");
    if (!canTransition("trainingBooking", booking.status, b.to)) throw conflict(`A booking cannot move from ${booking.status} to ${b.to}`);
    const sessionId = b.sessionId ?? booking.sessionId;
    await prisma.$transaction(async (tx) => {
      if (b.to === "CONFIRMED") {
        if (!sessionId) throw badRequest("Choose the session (date) for this booking first");
        await lockSession(tx, sessionId);
        const session = await tx.trainingSession.findUniqueOrThrow({ where: { id: sessionId } });
        if (session.status !== "SCHEDULED") throw conflict("This session is not open");
        const taken = await seatsTaken(tx, sessionId, id);
        if (session.capacity !== null && taken + booking._count.participants > session.capacity) throw conflict(`Not enough seats: ${session.capacity - taken} left, ${booking._count.participants} needed`);
      }
      await tx.trainingBooking.update({ where: { id }, data: { status: b.to, sessionId } });
    });
    await audit(req, "training.booking_transition", "training_booking", id, { from: booking.status, to: b.to });
    if (b.notifyCustomer) await notifyBooking(id, b.to, b.note, `training:${id}:${b.to}:${Date.now()}`);
    res.json({ ok: true });
  }),
);

/** Attendance and assessment per participant. */
adminTrainingRouter.put(
  "/participants/:id",
  requirePermission("training.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const b = parseBody(z.object({ attended: z.boolean(), passed: z.boolean(), result: z.string().trim().max(1000).default("") }), req);
    if (b.passed && !b.attended) throw badRequest("A participant can only pass after attending");
    const p = await prisma.participant.findUnique({ where: { id }, include: { certificate: true, booking: { include: { session: true } } } });
    if (!p) throw notFound("Participant");
    if (p.booking.session && p.booking.session.startsAt > new Date()) throw conflict("Attendance is recorded once the session has started");
    if (p.certificate && !p.certificate.revokedAt && !b.passed) throw conflict("Revoke the certificate before changing the result");
    await prisma.participant.update({ where: { id }, data: { attendedAt: b.attended ? p.attendedAt ?? new Date() : null, passedAt: b.passed ? p.passedAt ?? new Date() : null, result: b.result || null } });
    await audit(req, "training.participant_result", "participant", id, b);
    res.json({ ok: true });
  }),
);

/** Certificates are issued only after attendance, a pass and approval (spec §15). */
adminTrainingRouter.post(
  "/participants/:id/certificate",
  requirePermission("training.approve"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const p = await prisma.participant.findUnique({ where: { id }, include: { certificate: true, booking: { include: { session: true } } } });
    if (!p) throw notFound("Participant");
    if (!p.booking.session) throw conflict("The booking has no session");
    if (!p.attendedAt || !p.passedAt) throw conflict("Record attendance and a pass first");
    if (p.certificate && !p.certificate.revokedAt) throw conflict("A certificate has already been issued");
    if (p.certificate) await prisma.trainingCertificate.delete({ where: { id: p.certificate.id } }); // replaced after revocation
    const cert = await prisma.$transaction((tx) => issueCertificate(id, req.auth!.user.id, tx));
    await renderCertificatePdf(cert.id);
    await audit(req, "training.certificate_issue", "participant", id, { number: cert.number });
    res.status(201).json({ id: cert.id, number: cert.number, verifyUrl: verifyUrl(cert.verifyToken) });
  }),
);

adminTrainingRouter.post(
  "/certificates/:id/revoke",
  requirePermission("training.approve"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { reason } = parseBody(z.object({ reason: z.string().trim().min(3).max(500) }), req);
    const r = await prisma.trainingCertificate.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw notFound("Certificate");
    await audit(req, "training.certificate_revoke", "training_certificate", id, { reason });
    res.json({ ok: true });
  }),
);

adminTrainingRouter.get(
  "/certificates/:id/pdf",
  requirePermission("training.view"),
  ah(async (req, res) => {
    const c = await prisma.trainingCertificate.findUnique({ where: { id: uuidParam(req) } });
    if (!c) throw notFound("Certificate");
    const key = c.fileKey ?? (await renderCertificatePdf(c.id));
    res.set("Content-Type", "application/pdf");
    res.set("Content-Disposition", `inline; filename="${c.number}.pdf"`);
    res.send(await readFile(path.join(privateDir, key)));
  }),
);
