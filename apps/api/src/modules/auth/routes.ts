import { Router } from "express";
import argon2 from "argon2";
import rateLimit from "express-rate-limit";
import { generateSecret, generateURI, verifySync } from "otplib";
import QRCode from "qrcode";
import { z } from "zod";
import { prisma } from "../../core/db.js";
import { ah, AppError } from "../../core/errors.js";
import { parseBody } from "../../core/http.js";
import { createSession, destroySession, requireAuth } from "../../core/session.js";
import { decrypt, encrypt } from "../../core/crypto.js";
import { audit } from "../../core/audit.js";
import { invalidatePermissions } from "../../core/rbac.js";
import { issueCaptcha, verifyCaptcha } from "../../core/captcha.js";
import { env } from "../../core/env.js";

export const authRouter = Router();

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

// Brute-force protection: per IP, plus per-account lockout below.
const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false });
const mfaLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false });

// A dummy hash so unknown e-mail addresses take the same time as wrong passwords.
const DUMMY_HASH = await argon2.hash("not-a-real-password-placeholder-value");

export const passwordPolicy = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(200)
  .refine((p) => /[a-z]/i.test(p) && /\d/.test(p), "Use letters and at least one number");

/** Arithmetic captcha for the staff sign-in page. */
authRouter.get("/captcha", (_req, res) => {
  res.set("Cache-Control", "no-store").json(issueCaptcha());
});

authRouter.post(
  "/login",
  loginLimiter,
  ah(async (req, res) => {
    const { email, password, captcha } = parseBody(z.object({
      email: z.email().max(200), password: z.string().min(1).max(200),
      captcha: z.object({ token: z.string().max(300), answer: z.string().max(10) }).optional(),
    }), req);
    // A wrong answer is reported as such (the visitor gets a new sum). A missing captcha is not checked here:
    // staff accounts then fail below with the same message as a wrong password, so it reveals nothing.
    const captchaOk = captcha ? verifyCaptcha(captcha.token, captcha.answer) : false;
    if (captcha && !captchaOk) throw new AppError(400, "CAPTCHA_INVALID", "The answer to the sum is not correct. Please try the new sum.");
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    const invalid = new AppError(401, "INVALID_CREDENTIALS", "Email address or password is incorrect");

    if (!user || !user.isActive || user.deletedAt) {
      await argon2.verify(DUMMY_HASH, password).catch(() => false);
      throw invalid;
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppError(429, "ACCOUNT_LOCKED", "Too many failed attempts. Try again later.");
    }
    if (!(await argon2.verify(user.passwordHash, password)) || (user.type === "STAFF" && !captchaOk)) {
      const failures = user.failedLoginCount + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: failures >= MAX_FAILURES ? 0 : failures,
          lockedUntil: failures >= MAX_FAILURES ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        },
      });
      throw invalid;
    }

    await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
    // Session fixation: always a fresh session on login.
    if (req.auth) await destroySession(req, res);
    const { csrf } = await createSession(req, res, user.id, user.type);
    const roles = await prisma.userRole.findMany({ where: { userId: user.id }, include: { role: true } });
    const requiresMfa = env.STAFF_MFA_REQUIRED === "true" && roles.some((r) => r.role.requiresMfa);
    res.json({
      csrf,
      mfa: !requiresMfa ? "NOT_REQUIRED" : user.mfaEnabledAt ? "REQUIRED" : "SETUP_REQUIRED",
    });
  }),
);

authRouter.post(
  "/logout",
  ah(async (req, res) => {
    await destroySession(req, res);
    res.status(204).end();
  }),
);

authRouter.get(
  "/me",
  ah(async (req, res) => {
    if (!req.auth) {
      res.json({ user: null });
      return;
    }
    const a = req.auth;
    res.json({
      user: a.user,
      csrf: a.csrf,
      roles: a.roles,
      permissions: [...a.permissions],
      mfa: { required: a.requiresMfa, enabled: a.user.mfaEnabled, passed: a.mfaPassed },
    });
  }),
);

/** Starts TOTP enrolment. The secret is stored encrypted and only activated after a correct code. */
authRouter.post(
  "/mfa/setup",
  requireAuth,
  ah(async (req, res) => {
    const a = req.auth!;
    if (a.user.mfaEnabled) throw new AppError(409, "MFA_ALREADY_ENABLED", "Two-factor authentication is already enabled");
    const secret = generateSecret();
    await prisma.user.update({ where: { id: a.user.id }, data: { mfaSecretEnc: encrypt(secret) } });
    const uri = generateURI({ issuer: "Fermeditech", label: a.user.email, secret });
    res.json({ otpauthUri: uri, qrDataUrl: await QRCode.toDataURL(uri, { margin: 1, width: 220 }), secret });
  }),
);

authRouter.post(
  "/mfa/verify",
  requireAuth,
  mfaLimiter,
  ah(async (req, res) => {
    const { code } = parseBody(z.object({ code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }), req);
    const a = req.auth!;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: a.user.id } });
    if (!user.mfaSecretEnc) throw new AppError(400, "MFA_NOT_STARTED", "Start two-factor setup first");
    const result = verifySync({ token: code, secret: decrypt(user.mfaSecretEnc), epochTolerance: 30 });
    if (!result.valid) throw new AppError(401, "MFA_INVALID", "The code is incorrect or has expired");

    const enrolling = !user.mfaEnabledAt;
    await prisma.$transaction([
      ...(enrolling ? [prisma.user.update({ where: { id: user.id }, data: { mfaEnabledAt: new Date() } })] : []),
      prisma.session.update({ where: { id: a.sessionId }, data: { mfaPassed: true } }),
    ]);
    if (enrolling) await audit(req, "user.mfa_enabled", "user", user.id);
    invalidatePermissions(user.id);
    res.json({ ok: true });
  }),
);

authRouter.post(
  "/password",
  requireAuth,
  ah(async (req, res) => {
    const { currentPassword, newPassword } = parseBody(
      z.object({ currentPassword: z.string().min(1), newPassword: passwordPolicy }),
      req,
    );
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.user.id } });
    if (!(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Current password is incorrect");
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: await argon2.hash(newPassword) } }),
      // Sign out every other session.
      prisma.session.deleteMany({ where: { userId: user.id, NOT: { id: req.auth!.sessionId } } }),
    ]);
    await audit(req, "user.password_changed", "user", user.id);
    res.json({ ok: true });
  }),
);
