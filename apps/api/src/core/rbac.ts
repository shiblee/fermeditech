import type { NextFunction, Request, Response } from "express";
import type { PermissionKey } from "@fermeditech/shared";
import { prisma } from "./db.js";
import { forbidden } from "./errors.js";

const cache = new Map<string, { at: number; perms: Set<string> }>();
const TTL_MS = 30_000;

export async function loadPermissions(userId: string): Promise<Set<string>> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.perms;
  const rows = await prisma.rolePermission.findMany({
    where: { role: { users: { some: { userId } } } },
    select: { permission: { select: { key: true } } },
  });
  const perms = new Set(rows.map((r) => r.permission.key));
  cache.set(userId, { at: Date.now(), perms });
  return perms;
}

/** Call after role/permission changes so they apply immediately. */
export function invalidatePermissions(userId?: string) {
  if (userId) cache.delete(userId);
  else cache.clear();
}

export function can(req: Request, permission: PermissionKey): boolean {
  return Boolean(req.auth?.permissions.has(permission));
}

export function assertCan(req: Request, permission: PermissionKey) {
  if (!can(req, permission)) throw forbidden(`Missing permission: ${permission}`);
}

/** Route guard. Must run after requireStaff. The permissions are attached so the permission-matrix test can read them. */
export const requirePermission = (...permissions: PermissionKey[]) =>
  Object.assign(
    (req: Request, _res: Response, next: NextFunction) => {
      const missing = permissions.find((p) => !can(req, p));
      if (missing) return next(forbidden(`Missing permission: ${missing}`));
      next();
    },
    { permissions },
  );
