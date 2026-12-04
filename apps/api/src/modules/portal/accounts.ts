// Customer accounts (spec §18): registration, e-mail verification, password reset, invitations.
// Responses never reveal whether an e-mail address has an account (no account enumeration).
import { Router } from "express";
import argon2 from "argon2";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma, type Tx } from "../../core/db.js";
import { env } from "../../core/env.js";
import { ah, AppError } from "../../core/errors.js";
import { parseBody } from "../../core/http.js";
import { randomToken, sha256 } from "../../core/crypto.js";
import { createSession, destroySession, requireAuth } from "../../core/session.js";
import { audit } from "../../core/audit.js";
import { queueEmail } from "../../core/mail.js";
import { getSettingsMap } from "../settings/service.js";
import { passwordPolicy } from "../auth/routes.js";

export const accountsRouter = Router();

const HOUR = 3600_000;
export const TOKEN_TTL = { EMAIL_VERIFY: 48 * HOUR, PASSWORD_RESET: 1 * HOUR, ORG_INVITE: 7 * 24 * HOUR, EMAIL_CHANGE: 24 * HOUR, ACCOUNT_INVITE: 7 * 24 * HOUR } as const;
type Purpose = keyof typeof TOKEN_TTL;

const limiter = (limit: number) => rateLimit({ windowMs: 15 * 60_000, limit, standardHeaders: "draft-8", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many attempts. Please try again later." } } });

/** Issues a single-use token (only its hash is stored); earlier unused tokens for the same purpose are revoked. */
export async function issueToken(db: Tx | typeof prisma, userId: string, purpose: Purpose, payload?: Record<string, string>) {
  const raw = randomToken();
  await db.authToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: new Date() } });
  await db.authToken.create({ data: { userId, purpose, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + TOKEN_TTL[purpose]), payload: payload ?? undefined } });
  return raw;
}

/** Atomically consumes a token. Throws a uniform error for unknown, used or expired tokens. */
export async function consumeToken(tx: Tx, raw: string, purpose: Purpose) {
  const t = await tx.authToken.findUnique({ where: { tokenHash: sha256(raw) } });
  const invalid = new AppError(400, "TOKEN_INVALID", "This link is invalid or has expired. Request a new one.");
  if (!t || t.purpose !== purpose || t.usedAt || t.expiresAt < new Date()) throw invalid;
  const used = await tx.authToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!used.count) throw invalid;
  return t.userId;
}

/** Links the user to their CRM customer record (deduplicated on e-mail), creating it when missing. */
export async function ensureCustomer(tx: Tx, userId: string) {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, include: { customer: true } });
  if (user.customer) return user.customer;
  const name = `${user.firstName} ${user.lastName}`.trim() || user.email;
  const existing = await tx.customer.findUnique({ where: { email: user.email } });
  if (existing && !existing.userId) {
    return tx.customer.update({ where: { id: existing.id }, data: { userId, name: existing.name || name, phone: existing.phone ?? user.phone, preferredLocale: user.locale } });
  }
  if (existing) throw new AppError(409, "CONFLICT", "This customer record is linked to another account");
  return tx.customer.create({ data: { userId, email: user.email, name, phone: user.phone, preferredLocale: user.locale } });
}

export const portalLink = (path: string) => `${env.WEB_ORIGIN}/portal${path}`;
export const manufacturerLink = (path: string) => `${env.WEB_ORIGIN}/manufacturer${path}`;

/** Second e-mail of the sign-up: the account is active. Sent once per account (idempotency key). */
export async function sendWelcome(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.type !== "CUSTOMER") return;
  const contact = (await getSettingsMap(["business.contact"]))["business.contact"] ?? {};
  await queueEmail({
    to: user.email, templateKey: "auth.welcome", locale: user.locale, relatedType: "user", relatedId: user.id, idempotencyKey: `auth.welcome:${user.id}`,
    vars: { firstName: user.firstName, actionUrl: portalLink(""), supportPhone: String(contact.customerServicePhone ?? "") },
  });
}

async function sendVerification(user: { id: string; email: string; firstName: string; locale: string }) {
  const token = await issueToken(prisma, user.id, "EMAIL_VERIFY");
  await queueEmail({ to: user.email, templateKey: "auth.verify_email", locale: user.locale, relatedType: "user", relatedId: user.id, vars: { firstName: user.firstName, actionUrl: portalLink(`/verify?token=${token}`) } });
}

const locale = z.enum(["nl", "en"]).default("nl");

accountsRouter.post(
  "/register",
  limiter(10),
  ah(async (req, res) => {
    const features = (await getSettingsMap(["features"])).features ?? {};
    if (!features.customerRegistration) throw new AppError(403, "REGISTRATION_CLOSED", "Online registration is not open yet. Please contact customer service.");
    const b = parseBody(z.object({
      firstName: z.string().trim().min(1, "Enter your first name").max(80),
      lastName: z.string().trim().min(1, "Enter your last name").max(80),
      email: z.email("Enter a valid e-mail address").max(200),
      phone: z.string().trim().max(40).regex(/^[+0-9 ()-]*$/, "Enter a valid phone number").default(""),
      password: passwordPolicy,
      locale,
      privacyAck: z.literal(true, { message: "Please confirm that you have read the privacy statement" }),
      marketingOptIn: z.boolean().default(false),
    }), req);
    const email = b.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      // Same answer as a new registration. An unverified customer gets a fresh verification link.
      if (existing.type === "CUSTOMER" && !existing.emailVerifiedAt && existing.isActive) await sendVerification(existing);
      await argon2.hash(b.password); // keep timing similar
      res.status(201).json({ ok: true });
      return;
    }
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
    const user = await prisma.user.create({
      data: {
        email, type: "CUSTOMER", firstName: b.firstName, lastName: b.lastName, phone: b.phone || null, locale: b.locale,
        passwordHash: await argon2.hash(b.password), marketingOptIn: b.marketingOptIn, roles: { create: { roleId: role.id } },
      },
    });
    await prisma.consentRecord.create({ data: { subjectKey: user.id, purpose: "NECESSARY", granted: true, policyVersion: "privacy-ack" } });
    if (b.marketingOptIn) await prisma.consentRecord.create({ data: { subjectKey: user.id, purpose: "MARKETING", granted: true, policyVersion: "registration" } });
    await sendVerification(user);
    res.status(201).json({ ok: true });
  }),
);

accountsRouter.post(
  "/verify-email",
  limiter(20),
  ah(async (req, res) => {
    const { token } = parseBody(z.object({ token: z.string().min(20).max(100) }), req);
    const userId = await prisma.$transaction(async (tx) => {
      const id = await consumeToken(tx, token, "EMAIL_VERIFY");
      await tx.user.update({ where: { id }, data: { emailVerifiedAt: new Date() } });
      await ensureCustomer(tx, id);
      return id;
    });
    await audit(req, "user.email_verified", "user", userId);
    await sendWelcome(userId);
    res.json({ ok: true });
  }),
);

accountsRouter.post(
  "/verify-email/resend",
  requireAuth,
  limiter(5),
  ah(async (req, res) => {
    const u = req.auth!.user;
    if (!u.emailVerified) await sendVerification({ id: u.id, email: u.email, firstName: u.firstName, locale: u.locale });
    res.json({ ok: true });
  }),
);

accountsRouter.post(
  "/password/forgot",
  limiter(5),
  ah(async (req, res) => {
    const { email } = parseBody(z.object({ email: z.email().max(200) }), req);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (user && user.isActive && !user.deletedAt) {
      const token = await issueToken(prisma, user.id, "PASSWORD_RESET");
      const base = user.type === "STAFF" ? `${env.WEB_ORIGIN}/admin/reset-password` : user.type === "MANUFACTURER" ? manufacturerLink("/reset-password") : portalLink("/reset-password");
      await queueEmail({ to: user.email, templateKey: "auth.password_reset", locale: user.locale, relatedType: "user", relatedId: user.id, vars: { firstName: user.firstName, actionUrl: `${base}?token=${token}` } });
    }
    res.json({ ok: true });
  }),
);

accountsRouter.post(
  "/password/reset",
  limiter(10),
  ah(async (req, res) => {
    const { token, password } = parseBody(z.object({ token: z.string().min(20).max(100), password: passwordPolicy }), req);
    const hash = await argon2.hash(password);
    const userId = await prisma.$transaction(async (tx) => {
      const id = await consumeToken(tx, token, "PASSWORD_RESET");
      // Following the link proves control of the mailbox, so it also verifies the address.
      const u = await tx.user.update({ where: { id }, data: { passwordHash: hash, failedLoginCount: 0, lockedUntil: null } });
      const firstVerification = !u.emailVerifiedAt;
      if (firstVerification) {
        await tx.user.update({ where: { id }, data: { emailVerifiedAt: new Date() } });
        if (u.type === "CUSTOMER") await ensureCustomer(tx, id);
      }
      await tx.session.deleteMany({ where: { userId: id } }); // sign out everywhere
      return { id, firstVerification };
    }).then((r) => { if (r.firstVerification) void sendWelcome(r.id); return r.id; });
    if (req.auth?.user.id === userId) await destroySession(req, res);
    await audit(req, "user.password_reset", "user", userId);
    res.json({ ok: true });
  }),
);

/** Accounts created by staff (manufacturer accounts): the invited person chooses a password. */
accountsRouter.post(
  "/account-invite/accept",
  limiter(10),
  ah(async (req, res) => {
    const { token, password } = parseBody(z.object({ token: z.string().min(20).max(100), password: passwordPolicy }), req);
    const hash = await argon2.hash(password);
    const userId = await prisma.$transaction(async (tx) => {
      const id = await consumeToken(tx, token, "ACCOUNT_INVITE");
      await tx.user.update({ where: { id }, data: { passwordHash: hash, emailVerifiedAt: new Date(), failedLoginCount: 0, lockedUntil: null } });
      return id;
    });
    await audit(req, "user.invite_accepted", "user", userId);
    res.json({ ok: true });
  }),
);

/** Invitation details for the accept page (no personal data beyond the invited address). */
accountsRouter.get(
  "/invite",
  limiter(30),
  ah(async (req, res) => {
    const token = String(req.query.token ?? "");
    const t = token.length >= 20 ? await prisma.authToken.findUnique({ where: { tokenHash: sha256(token) } }) : null;
    if (!t || t.purpose !== "ORG_INVITE" || t.usedAt || t.expiresAt < new Date()) throw new AppError(400, "TOKEN_INVALID", "This invitation is invalid or has expired. Ask for a new one.");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: t.userId }, include: { memberships: { include: { organization: { select: { name: true } } } } } });
    res.json({ email: user.email, firstName: user.firstName, lastName: user.lastName, organizations: user.memberships.map((m) => m.organization.name) });
  }),
);

accountsRouter.post(
  "/invite/accept",
  limiter(10),
  ah(async (req, res) => {
    const b = parseBody(z.object({
      token: z.string().min(20).max(100),
      firstName: z.string().trim().min(1).max(80),
      lastName: z.string().trim().min(1).max(80),
      password: passwordPolicy,
      privacyAck: z.literal(true, { message: "Please confirm that you have read the privacy statement" }),
    }), req);
    const hash = await argon2.hash(b.password);
    // Invitations are only issued to new accounts (existing customers are added directly), so the
    // invitee always chooses their own password here. Following the link verifies the address.
    const user = await prisma.$transaction(async (tx) => {
      const id = await consumeToken(tx, b.token, "ORG_INVITE");
      const u = await tx.user.update({ where: { id }, data: { firstName: b.firstName, lastName: b.lastName, passwordHash: hash, emailVerifiedAt: new Date(), isActive: true } });
      await ensureCustomer(tx, id);
      await tx.consentRecord.create({ data: { subjectKey: id, purpose: "NECESSARY", granted: true, policyVersion: "privacy-ack" } });
      return u;
    });
    if (req.auth) await destroySession(req, res);
    const { csrf } = await createSession(req, res, user.id, "CUSTOMER");
    await audit(req, "user.invite_accepted", "user", user.id);
    res.json({ ok: true, csrf });
  }),
);

/* ───── E-mail address change: confirmed from the new address; the old address is warned ───── */

accountsRouter.post(
  "/email/change",
  requireAuth,
  limiter(5),
  ah(async (req, res) => {
    const { newEmail, password } = parseBody(z.object({ newEmail: z.email("Enter a valid e-mail address").max(200), password: z.string().min(1).max(200) }), req);
    const email = newEmail.toLowerCase();
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.user.id } });
    if (!(await argon2.verify(user.passwordHash, password))) throw new AppError(401, "INVALID_CREDENTIALS", "Your password is incorrect");
    if (email === user.email) throw new AppError(400, "BAD_REQUEST", "This is already your e-mail address");
    // Do not reveal whether the address is in use: the confirmation simply fails later.
    if (!(await prisma.user.findUnique({ where: { email } }))) {
      const token = await issueToken(prisma, user.id, "EMAIL_CHANGE", { newEmail: email });
      const base = user.type === "STAFF" ? `${env.WEB_ORIGIN}/admin/confirm-email` : portalLink("/confirm-email");
      await queueEmail({ to: email, templateKey: "auth.email_change", locale: user.locale, relatedType: "user", relatedId: user.id, vars: { firstName: user.firstName, newEmail: email, actionUrl: `${base}?token=${token}` } });
    }
    await audit(req, "user.email_change_requested", "user", user.id);
    res.json({ ok: true });
  }),
);

accountsRouter.post(
  "/email/confirm",
  limiter(10),
  ah(async (req, res) => {
    const { token } = parseBody(z.object({ token: z.string().min(20).max(100) }), req);
    const t = await prisma.authToken.findUnique({ where: { tokenHash: sha256(token) } });
    const newEmail = (t?.payload as { newEmail?: string } | null)?.newEmail;
    if (!t || !newEmail) throw new AppError(400, "TOKEN_INVALID", "This link is invalid or has expired. Request a new one.");
    const result = await prisma.$transaction(async (tx) => {
      const userId = await consumeToken(tx, token, "EMAIL_CHANGE");
      if (await tx.user.findUnique({ where: { email: newEmail } })) throw new AppError(409, "EMAIL_TAKEN", "This e-mail address is already used by another account. Please contact customer service.");
      const before = await tx.user.findUniqueOrThrow({ where: { id: userId }, include: { customer: true } });
      await tx.user.update({ where: { id: userId }, data: { email: newEmail, emailVerifiedAt: new Date() } });
      if (before.customer) {
        const other = await tx.customer.findUnique({ where: { email: newEmail } });
        if (other && other.id !== before.customer.id) throw new AppError(409, "EMAIL_TAKEN", "This e-mail address belongs to another customer record. Please contact customer service to merge them.");
        await tx.customer.update({ where: { id: before.customer.id }, data: { email: newEmail } });
      }
      await tx.session.deleteMany({ where: { userId } }); // sign in again with the new address
      return before;
    });
    const phone = (await getSettingsMap(["business.contact"]))["business.contact"]?.customerServicePhone ?? "";
    await queueEmail({ to: result.email, templateKey: "auth.email_changed", locale: result.locale, relatedType: "user", relatedId: result.id, vars: { firstName: result.firstName, newEmail, supportPhone: phone } });
    if (req.auth?.user.id === result.id) await destroySession(req, res);
    await audit(req, "user.email_changed", "user", result.id, { from: result.email, to: newEmail });
    res.json({ ok: true });
  }),
);
