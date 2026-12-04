// Permission matrix (docs/08 §2, Authorization): every admin endpoint × every role, generated from the
// router itself and the shared permission definition, so a new endpoint is covered without editing this file.
//  - Every admin endpoint declares its permission with requirePermission, or is listed below with the
//    check it does inside the handler.
//  - A role without the permission gets 403 (all methods).
//  - A role with the permission is let through (GET only, so the test changes no data).
//  - Customers and anonymous visitors are refused on every admin endpoint.
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROLE_SEEDS, permissionsForRole } from "@fermeditech/shared";
import { prisma } from "../src/core/db.js";
import { invalidatePermissions } from "../src/core/rbac.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";
import argon2 from "argon2";

type Route = { method: string; path: string; perms: string[] };

function listRoutes(): Route[] {
  const out: Route[] = [];
  // Express 5 router internals: layers keep their mount path in rawPath.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walk = (stack: any[], prefix: string, inherited: string[]) => {
    const perms = [...inherited];
    for (const layer of stack) {
      const path = typeof layer.rawPath === "string" ? layer.rawPath : "";
      if (layer.route) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const own = layer.route.stack.flatMap((x: any) => x.handle.permissions ?? []);
        for (const m of Object.keys(layer.route.methods)) out.push({ method: m.toUpperCase(), path: prefix + layer.route.path, perms: [...perms, ...own] });
      } else if (layer.handle?.stack) walk(layer.handle.stack, prefix + (path === "/" ? "" : path), perms);
      else if (layer.handle?.permissions) perms.push(...layer.handle.permissions);
    }
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walk((app as any).router.stack, "", []);
  return out;
}

/** Endpoints that check permissions inside the handler (per request type or per workflow transition). */
const CHECKED_IN_HANDLER = new Set([
  "POST /api/admin/devices/:id/registration", // device_registrations.<transition>
  "POST /api/admin/devices/:id/operational", // devices.<transition>
  "GET /api/admin/service-requests/", // lists only the types the user may view
  "POST /api/admin/service-requests/", // service_requests.create or breakdowns.create, by type
  "GET /api/admin/service-requests/:id",
  "POST /api/admin/service-requests/:id/transition",
  "PUT /api/admin/service-requests/:id",
  "POST /api/admin/service-requests/:id/notes",
  "POST /api/admin/service-requests/:id/assign",
  "DELETE /api/admin/service-requests/:id/assign/:technicianId",
  "POST /api/admin/service-requests/:id/appointments",
  "PUT /api/admin/service-requests/:id/appointments/:appointmentId",
  "GET /api/admin/service-requests/:id/replacement-units",
  "POST /api/admin/quotations/:id/transition", // quotations.edit / approve / transition, by target
  "POST /api/admin/rentals/:id/transition", // rentals.transition
  "POST /api/admin/holiday/:id/transition", // holiday.transition
]);

const fill = (path: string) => path.replace(/:([A-Za-z]+)/g, (_m, name: string) => (/id$/i.test(name) ? randomUUID() : "x"));
const key = (r: Route) => `${r.method} ${r.path}`;

const routes = listRoutes();
const admin = routes.filter((r) => r.path.startsWith("/api/admin/"));
const guarded = admin.filter((r) => r.perms.length);
const staffRoles = ROLE_SEEDS.filter((r) => r.type === "STAFF");
const emails: string[] = [];

describe("permission matrix", () => {
  it("finds the admin endpoints", () => {
    expect(admin.length).toBeGreaterThan(150);
  });

  it("every admin endpoint declares a permission or is a known in-handler check", () => {
    const undeclared = admin.filter((r) => !r.perms.length).map(key).filter((k) => !CHECKED_IN_HANDLER.has(k));
    expect(undeclared).toEqual([]);
    // Keep the list honest: entries that no longer exist or gained a guard are removed.
    const stale = [...CHECKED_IN_HANDLER].filter((k) => !admin.some((r) => key(r) === k && !r.perms.length));
    expect(stale).toEqual([]);
  });

  it("anonymous visitors get 401 on every admin endpoint", async () => {
    for (const r of admin) {
      const res = await request(app)[r.method.toLowerCase() as "get"](fill(r.path)).set("Origin", ORIGIN);
      expect([401, 403], key(r)).toContain(res.status);
    }
  });

  describe("customer accounts", () => {
    const email = "matrix-customer@test.local";
    beforeAll(async () => {
      emails.push(email);
      await prisma.user.deleteMany({ where: { email } });
      await prisma.user.create({ data: { email, type: "CUSTOMER", firstName: "Matrix", lastName: "Customer", passwordHash: await argon2.hash(PASSWORD), emailVerifiedAt: new Date() } });
    });
    it("are refused on every admin endpoint", async () => {
      const agent = request.agent(app);
      const login = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD });
      expect(login.status).toBe(200);
      for (const r of admin) {
        const res = await agent[r.method.toLowerCase() as "get"](fill(r.path)).set("Origin", ORIGIN).set("x-csrf-token", login.body.csrf);
        expect([401, 403], key(r)).toContain(res.status);
      }
    });
  });

  // One signed-in staff user whose role is switched per check (one sign-in keeps clear of the MFA rate limit).
  describe("staff roles", () => {
    const email = "matrix-staff@test.local";
    let session: Awaited<ReturnType<typeof signIn>>;
    let userId: string;

    beforeAll(async () => {
      emails.push(email);
      session = await signIn(email, await staffUser(email, "auditor"));
      userId = (await prisma.user.findUniqueOrThrow({ where: { email } })).id;
    });

    for (const role of staffRoles) {
      it(`${role.key}: 403 exactly where a permission is missing, through where it is granted`, async () => {
        const roleId = (await prisma.role.findUniqueOrThrow({ where: { key: role.key } })).id;
        await prisma.userRole.deleteMany({ where: { userId } });
        await prisma.userRole.create({ data: { userId, roleId } });
        invalidatePermissions(userId);
        const granted = new Set<string>(permissionsForRole(role));
        const wrong: string[] = [];
        for (const r of guarded) {
          const allowed = r.perms.every((p) => granted.has(p));
          if (allowed && r.method !== "GET") continue; // would change data
          const url = fill(r.path);
          const res = r.method === "GET" ? await session.get(url) : await session.send(r.method.toLowerCase() as "post" | "put" | "delete", url, {});
          if (allowed ? res.status === 403 || res.status >= 500 : res.status !== 403) wrong.push(`${key(r)} [${r.perms.join(", ")}] → ${res.status}`);
        }
        expect(wrong).toEqual([]);
      });
    }
  });

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { user: { email: { in: emails } } } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
  });
});
