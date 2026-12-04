// Cookie sessions + CSRF (docs/02 §5.4).
// - ft_sid: HttpOnly, SameSite=Lax random token. Only its SHA-256 is stored.
// - ft_csrf: readable token. State-changing requests must echo it in X-CSRF-Token.
import type { NextFunction, Request, Response } from "express";
import { prisma } from "./db.js";
import { env, isProd } from "./env.js";
import { randomToken, safeEqual, sha256 } from "./crypto.js";
import { AppError, forbidden } from "./errors.js";
import { loadPermissions } from "./rbac.js";

export const SESSION_COOKIE = "ft_sid";
export const CSRF_COOKIE = "ft_csrf";

export type UserKind = "STAFF" | "CUSTOMER" | "MANUFACTURER";

export interface AuthContext {
  sessionId: string;
  csrf: string;
  mfaPassed: boolean;
  user: { id: string; email: string; type: UserKind; firstName: string; lastName: string; locale: string; mfaEnabled: boolean; emailVerified: boolean };
  requiresMfa: boolean;
  permissions: Set<string>;
  roles: string[];
  /** MANUFACTURER accounts: the one manufacturer whose data they may see. */
  manufacturerId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const cookieBase = { httpOnly: true, secure: isProd, sameSite: "lax" as const, path: "/" };

function sessionLifetimeMs(type: UserKind) {
  return type === "STAFF" ? env.STAFF_SESSION_MAX_HOURS * 3600_000 : env.CUSTOMER_SESSION_DAYS * 86400_000;
}

export async function createSession(req: Request, res: Response, userId: string, type: UserKind) {
  const token = randomToken();
  const csrf = randomToken(24);
  const expiresAt = new Date(Date.now() + sessionLifetimeMs(type));
  await prisma.session.create({
    data: {
      id: sha256(token),
      userId,
      csrfSecret: csrf,
      ip: req.ip ?? null,
      userAgent: req.get("user-agent")?.slice(0, 300) ?? null,
      expiresAt,
    },
  });
  res.cookie(SESSION_COOKIE, token, { ...cookieBase, expires: expiresAt });
  res.cookie(CSRF_COOKIE, csrf, { ...cookieBase, httpOnly: false, expires: expiresAt });
  return { csrf };
}

export async function destroySession(req: Request, res: Response) {
  if (req.auth) await prisma.session.deleteMany({ where: { id: req.auth.sessionId } });
  res.clearCookie(SESSION_COOKIE, cookieBase);
  res.clearCookie(CSRF_COOKIE, { ...cookieBase, httpOnly: false });
}

/** Loads the session (if any) and enforces idle timeout for staff. Never throws for anonymous users. */
export async function loadSession(req: Request, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== "string" || token.length < 20) return next();
    const id = sha256(token);
    const session = await prisma.session.findUnique({
      where: { id },
      include: { user: { include: { roles: { include: { role: true } } } } },
    });
    const now = Date.now();
    const user = session?.user;
    const idleLimit = env.STAFF_SESSION_IDLE_MIN * 60_000;
    const expired =
      !session ||
      !user ||
      !user.isActive ||
      user.deletedAt ||
      session.expiresAt.getTime() < now ||
      (user.type === "STAFF" && now - session.lastSeenAt.getTime() > idleLimit);
    if (expired) {
      if (session) await prisma.session.delete({ where: { id } }).catch(() => undefined);
      res.clearCookie(SESSION_COOKIE, cookieBase);
      return next();
    }
    // Touch at most once a minute to limit writes.
    if (now - session.lastSeenAt.getTime() > 60_000) {
      await prisma.session.update({ where: { id }, data: { lastSeenAt: new Date() } });
    }
    req.auth = {
      sessionId: id,
      csrf: session.csrfSecret,
      mfaPassed: session.mfaPassed,
      user: {
        id: user.id,
        email: user.email,
        type: user.type,
        firstName: user.firstName,
        lastName: user.lastName,
        locale: user.locale,
        mfaEnabled: Boolean(user.mfaEnabledAt),
        emailVerified: Boolean(user.emailVerifiedAt),
      },
      requiresMfa: env.STAFF_MFA_REQUIRED === "true" && user.roles.some((r) => r.role.requiresMfa),
      roles: user.roles.map((r) => r.role.key),
      permissions: await loadPermissions(user.id),
      manufacturerId: user.manufacturerId,
    };
    next();
  } catch (e) {
    next(e);
  }
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence in depth:
 * 1. Origin/Referer must match WEB_ORIGIN for every state-changing request.
 * 2. With a session, X-CSRF-Token must equal the session's CSRF secret.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get("origin") ?? (req.get("referer") ? new URL(req.get("referer")!).origin : undefined);
  if (origin && origin !== env.WEB_ORIGIN) return next(new AppError(403, "BAD_ORIGIN", "Cross-origin request rejected"));
  if (!origin && isProd) return next(new AppError(403, "BAD_ORIGIN", "Missing Origin header"));
  if (req.auth) {
    const header = req.get("x-csrf-token") ?? "";
    if (!safeEqual(header, req.auth.csrf)) return next(new AppError(403, "CSRF", "Invalid CSRF token"));
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(new AppError(401, "UNAUTHENTICATED", "Please sign in"));
  next();
}

/** Customer portal routes: a signed-in customer with a verified e-mail address. */
export function requireCustomer(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(new AppError(401, "UNAUTHENTICATED", "Please sign in"));
  if (req.auth.user.type !== "CUSTOMER") return next(new AppError(403, "NOT_A_CUSTOMER", "The portal is for customer accounts. Staff use the admin panel."));
  if (!req.auth.user.emailVerified) return next(new AppError(403, "EMAIL_UNVERIFIED", "Confirm your e-mail address first"));
  next();
}

/** Manufacturer portal routes: an active manufacturer account, scoped to its own manufacturer. */
export function requireManufacturer(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(new AppError(401, "UNAUTHENTICATED", "Please sign in"));
  if (req.auth.user.type !== "MANUFACTURER" || !req.auth.manufacturerId) return next(new AppError(403, "NOT_A_MANUFACTURER", "This area is for manufacturer accounts."));
  next();
}

/** Staff-only routes. Staff with an MFA-requiring role must have enrolled and passed MFA in this session. */
export function requireStaff(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(new AppError(401, "UNAUTHENTICATED", "Please sign in"));
  if (req.auth.user.type !== "STAFF") return next(forbidden());
  if (req.auth.requiresMfa) {
    if (!req.auth.user.mfaEnabled) return next(new AppError(403, "MFA_SETUP_REQUIRED", "Set up two-factor authentication first"));
    if (!req.auth.mfaPassed) return next(new AppError(403, "MFA_REQUIRED", "Two-factor verification required"));
  }
  next();
}
