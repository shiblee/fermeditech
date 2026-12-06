import type { NextFunction, Request, Response } from "express";
import type { PermissionKey } from "@fermeditech/shared";
import { forbidden } from "./errors.js";

export function can(req: Request, permission: PermissionKey): boolean {
  return Boolean(req.auth?.permissions.has(permission));
}

export function assertCan(req: Request, permission: PermissionKey) {
  if (!can(req, permission)) throw forbidden(`Missing permission: ${permission}`);
}

/** Route guard. Must run after requireAdmin. Every admin holds every permission; the keys label each endpoint
 * and are attached so the permission-matrix test can check that every admin endpoint declares one. */
export const requirePermission = (...permissions: PermissionKey[]) =>
  Object.assign(
    (req: Request, _res: Response, next: NextFunction) => {
      const missing = permissions.find((p) => !can(req, p));
      if (missing) return next(forbidden(`Missing permission: ${missing}`));
      next();
    },
    { permissions },
  );
