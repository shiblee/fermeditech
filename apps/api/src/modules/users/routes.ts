import { Router } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { ALL_PERMISSIONS, MODULES, ACTIONS } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, badRequest, forbidden, notFound } from "../../core/errors.js";
import { paged, pagination, parseBody, parseQuery, uuidParam } from "../../core/http.js";
import { requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { invalidatePermissions } from "../../core/rbac.js";
import { passwordPolicy } from "../auth/routes.js";

export const adminUsersRouter = Router();
export const adminRolesRouter = Router();

const userView = {
  id: true, email: true, firstName: true, lastName: true, type: true, isActive: true,
  mfaEnabledAt: true, lastLoginAt: true, createdAt: true, roles: { select: { role: { select: { key: true, name: true } } } },
} as const;

adminUsersRouter.get(
  "/",
  requirePermission("users.view"),
  ah(async (req, res) => {
    const { page, pageSize, q } = parseQuery(pagination, req);
    const where = {
      deletedAt: null,
      type: "STAFF" as const,
      ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" as const } }, { lastName: { contains: q, mode: "insensitive" as const } }] } : {}),
    };
    const [total, items] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({ where, select: userView, orderBy: { createdAt: "asc" }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    res.json(paged(items.map((u) => ({ ...u, roles: u.roles.map((r) => r.role) })), total, page, pageSize));
  }),
);

const staffRoleKeys = async () => (await prisma.role.findMany({ where: { NOT: { key: { in: ["customer", "org_admin", "org_staff"] } } } })).map((r) => r.key);

adminUsersRouter.post(
  "/",
  requirePermission("users.create"),
  ah(async (req, res) => {
    const body = parseBody(
      z.object({
        email: z.email().max(200),
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        password: passwordPolicy,
        roles: z.array(z.string()).min(1),
      }),
      req,
    );
    const allowed = await staffRoleKeys();
    if (body.roles.some((r) => !allowed.includes(r))) throw badRequest("Unknown role");
    if (body.roles.includes("super_admin") && !req.auth!.roles.includes("super_admin")) throw forbidden("Only a Super Administrator can grant that role");
    const roles = await prisma.role.findMany({ where: { key: { in: body.roles } } });
    const user = await prisma.user.create({
      data: {
        email: body.email.toLowerCase(),
        firstName: body.firstName,
        lastName: body.lastName,
        type: "STAFF",
        passwordHash: await argon2.hash(body.password),
        emailVerifiedAt: new Date(),
        roles: { create: roles.map((r) => ({ roleId: r.id })) },
      },
      select: userView,
    });
    await audit(req, "user.create", "user", user.id, { email: user.email, roles: body.roles });
    res.status(201).json(user);
  }),
);

adminUsersRouter.put(
  "/:id",
  requirePermission("users.edit"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const body = parseBody(z.object({ isActive: z.boolean(), roles: z.array(z.string()).min(1), resetMfa: z.boolean().default(false) }), req);
    const user = await prisma.user.findFirst({ where: { id, type: "STAFF", deletedAt: null }, include: { roles: { include: { role: true } } } });
    if (!user) throw notFound("User");
    const isSuper = req.auth!.roles.includes("super_admin");
    const touchesSuper = body.roles.includes("super_admin") || user.roles.some((r) => r.role.key === "super_admin");
    if (touchesSuper && !isSuper) throw forbidden("Only a Super Administrator can change Super Administrator accounts");
    if (id === req.auth!.user.id && (!body.isActive || !body.roles.includes("super_admin")) && user.roles.some((r) => r.role.key === "super_admin")) {
      throw badRequest("You cannot remove your own Super Administrator access");
    }
    const allowed = await staffRoleKeys();
    if (body.roles.some((r) => !allowed.includes(r))) throw badRequest("Unknown role");
    const roles = await prisma.role.findMany({ where: { key: { in: body.roles } } });
    await prisma.$transaction([
      prisma.userRole.deleteMany({ where: { userId: id } }),
      prisma.userRole.createMany({ data: roles.map((r) => ({ userId: id, roleId: r.id })) }),
      prisma.user.update({
        where: { id },
        data: { isActive: body.isActive, ...(body.resetMfa ? { mfaEnabledAt: null, mfaSecretEnc: null } : {}) },
      }),
      ...(!body.isActive || body.resetMfa ? [prisma.session.deleteMany({ where: { userId: id } })] : []),
    ]);
    invalidatePermissions(id);
    await audit(req, "user.update", "user", id, {
      before: { isActive: user.isActive, roles: user.roles.map((r) => r.role.key) },
      after: body,
    });
    res.json({ ok: true });
  }),
);

adminRolesRouter.get(
  "/",
  requirePermission("roles.view"),
  ah(async (_req, res) => {
    const roles = await prisma.role.findMany({
      orderBy: { createdAt: "asc" },
      include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } },
    });
    res.json({
      modules: MODULES,
      actions: ACTIONS,
      items: roles.map((r) => ({
        id: r.id, key: r.key, name: r.name, description: r.description, isSystem: r.isSystem, requiresMfa: r.requiresMfa,
        userCount: r._count.users, permissions: r.permissions.map((p) => p.permission.key),
      })),
    });
  }),
);

adminRolesRouter.put(
  "/:id",
  requirePermission("roles.manage"),
  ah(async (req, res) => {
    const id = uuidParam(req);
    const { permissions } = parseBody(z.object({ permissions: z.array(z.enum(ALL_PERMISSIONS as [string, ...string[]])) }), req);
    const role = await prisma.role.findUnique({ where: { id }, include: { permissions: { include: { permission: true } } } });
    if (!role) throw notFound("Role");
    if (role.key === "super_admin") throw badRequest("The Super Administrator role always has every permission");
    const rows = await prisma.permission.findMany({ where: { key: { in: permissions } } });
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId: id } }),
      prisma.rolePermission.createMany({ data: rows.map((p) => ({ roleId: id, permissionId: p.id })) }),
    ]);
    invalidatePermissions();
    await audit(req, "role.update", "role", id, { before: role.permissions.map((p) => p.permission.key), after: permissions });
    res.json({ ok: true });
  }),
);
