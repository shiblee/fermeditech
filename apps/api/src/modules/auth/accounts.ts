// Account self-service: forgotten password (admins: a link; manufacturers: a 6-digit code by e-mail, D54), password
// reset and (admins only) e-mail address change. "Forgot password" never reveals whether an address has an account.
import { Router } from "express";
import argon2 from "argon2";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma, type Tx } from "../../core/db.js";
import { env } from "../../core/env.js";
import { ah, AppError } from "../../core/errors.js";
import { parseBody } from "../../core/http.js";
import { randomInt } from "node:crypto";
import { randomToken, safeEqual, sha256 } from "../../core/crypto.js";
import { destroySession, requireAuth } from "../../core/session.js";
import { audit } from "../../core/audit.js";
import { queueEmail } from "../../core/mail.js";
import { getSettingsMap } from "../settings/service.js";
import { passwordPolicy } from "./routes.js";

export const accountsRouter = Router();

const HOUR = 3600_000;
export const TOKEN_TTL = { PASSWORD_RESET: 1 * HOUR, EMAIL_CHANGE: 24 * HOUR } as const;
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

accountsRouter.post(
  "/password/forgot",
  limiter(5),
  ah(async (req, res) => {
    const { email } = parseBody(z.object({ email: z.email().max(200) }), req);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    // Admins only: manufacturers reset their password with a code (below).
    if (user && user.type === "ADMIN" && user.isActive && !user.deletedAt) {
      const token = await issueToken(prisma, user.id, "PASSWORD_RESET");
      const actionUrl = `${env.WEB_ORIGIN}/admin/reset-password?token=${token}`;
      await queueEmail({ to: user.email, templateKey: "auth.password_reset", locale: user.locale, relatedType: "user", relatedId: user.id, vars: { name: user.name, actionUrl } });
    }
    res.json({ ok: true });
  }),
);

/* ───── Manufacturers: forgotten password with a one-time code ───── */

const CODE_MINUTES = 10;
const CODE_ATTEMPTS = 5;
const CODE_PURPOSE = "PASSWORD_RESET_CODE";
const codeInvalid = () => new AppError(400, "CODE_INVALID", "This code is wrong or has expired.", [{ path: "code", message: "This code is wrong or has expired." }]);
const activeManufacturer = (email: string) => prisma.user.findFirst({ where: { email: email.toLowerCase(), type: "MANUFACTURER", isActive: true, deletedAt: null, manufacturerId: { not: null } } });

/** Sends a 6-digit code to a manufacturer's address. Same answer for unknown addresses. */
accountsRouter.post(
  "/manufacturer/password/forgot",
  limiter(5),
  ah(async (req, res) => {
    const { email, locale } = parseBody(z.object({ email: z.email().max(200), locale: z.enum(["nl", "en"]).default("nl") }), req);
    const user = await activeManufacturer(email);
    if (user) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const salt = randomToken(16);
      await prisma.$transaction([
        prisma.authToken.updateMany({ where: { userId: user.id, purpose: CODE_PURPOSE, usedAt: null }, data: { usedAt: new Date() } }), // one valid code at a time
        prisma.authToken.create({ data: { userId: user.id, purpose: CODE_PURPOSE, tokenHash: sha256(`${salt}:${code}`), payload: { salt, attempts: 0 }, expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) } }),
      ]);
      await queueEmail({ to: user.email, templateKey: "auth.password_code", locale, relatedType: "user", relatedId: user.id, vars: { name: user.name, code, minutes: String(CODE_MINUTES) } });
    }
    res.json({ ok: true });
  }),
);

/** Checks the code; a correct one is exchanged for a short-lived reset token (used by /password/reset). */
accountsRouter.post(
  "/manufacturer/password/verify-code",
  limiter(15),
  ah(async (req, res) => {
    const { email, code } = parseBody(z.object({ email: z.email().max(200), code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") }), req);
    const user = await activeManufacturer(email);
    const t = user ? await prisma.authToken.findFirst({ where: { userId: user.id, purpose: CODE_PURPOSE, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } }) : null;
    if (!user || !t) throw codeInvalid();
    const p = (t.payload ?? {}) as { salt?: string; attempts?: number };
    if (!p.salt || !safeEqual(sha256(`${p.salt}:${code}`), t.tokenHash)) {
      const attempts = (p.attempts ?? 0) + 1;
      // Too many wrong tries: the code stops working and a new one must be requested.
      await prisma.authToken.update({ where: { id: t.id }, data: { payload: { ...p, attempts }, ...(attempts >= CODE_ATTEMPTS ? { usedAt: new Date() } : {}) } });
      throw codeInvalid();
    }
    const used = await prisma.authToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!used.count) throw codeInvalid();
    res.json({ token: await issueToken(prisma, user.id, "PASSWORD_RESET") });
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
      await tx.user.update({ where: { id }, data: { passwordHash: hash, failedLoginCount: 0, lockedUntil: null, emailVerifiedAt: new Date() } });
      await tx.session.deleteMany({ where: { userId: id } }); // sign out everywhere
      return id;
    });
    if (req.auth?.user.id === userId) await destroySession(req, res);
    await audit(req, "user.password_reset", "user", userId);
    res.json({ ok: true });
  }),
);

/* ───── E-mail address change: confirmed from the new address; the old address is warned ───── */

accountsRouter.post(
  "/email/change",
  requireAuth,
  (req, _res, next) => next(req.auth!.user.type === "ADMIN" ? undefined : new AppError(403, "FORBIDDEN", "Ask Fermeditech to change your e-mail address")),
  limiter(5),
  ah(async (req, res) => {
    const { newEmail, password } = parseBody(z.object({ newEmail: z.email("Enter a valid e-mail address").max(200), password: z.string().min(1).max(200) }), req);
    const email = newEmail.toLowerCase();
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.user.id } });
    if (!(await argon2.verify(user.passwordHash, password))) throw new AppError(401, "INVALID_CREDENTIALS", "Your password is incorrect", [{ path: "password", message: "Your password is incorrect" }]);
    if (email === user.email) throw new AppError(400, "SAME_EMAIL", "This is already your e-mail address", [{ path: "newEmail", message: "This is already your e-mail address" }]);
    if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new AppError(409, "EMAIL_IN_USE", "This e-mail address is already in use", [{ path: "newEmail", message: "This e-mail address is already in use" }]);
    }
    const token = await issueToken(prisma, user.id, "EMAIL_CHANGE", { newEmail: email });
    const actionUrl = `${env.WEB_ORIGIN}/admin/confirm-email?token=${token}`;
    await queueEmail({ to: email, templateKey: "auth.email_change", locale: user.locale, relatedType: "user", relatedId: user.id, vars: { name: user.name, newEmail: email, actionUrl } });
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
      if (await tx.user.findUnique({ where: { email: newEmail } })) throw new AppError(409, "EMAIL_TAKEN", "This e-mail address is already used by another account.");
      const before = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      await tx.user.update({ where: { id: userId }, data: { email: newEmail, emailVerifiedAt: new Date() } });
      await tx.session.deleteMany({ where: { userId } }); // sign in again with the new address
      return before;
    });
    const phone = (await getSettingsMap(["business.contact"]))["business.contact"]?.customerServicePhone ?? "";
    await queueEmail({ to: result.email, templateKey: "auth.email_changed", locale: result.locale, relatedType: "user", relatedId: result.id, vars: { name: result.name, newEmail, supportPhone: phone } });
    if (req.auth?.user.id === result.id) await destroySession(req, res);
    await audit(req, "user.email_changed", "user", result.id, { from: result.email, to: newEmail });
    res.json({ ok: true });
  }),
);
