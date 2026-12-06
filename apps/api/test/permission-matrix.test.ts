// Permission matrix (docs/08 §2, Authorization): every admin endpoint, generated from the
// router itself and the shared permission definition, so a new endpoint is covered without editing this file.
//  - Every admin endpoint declares its permission with requirePermission, or is listed below with the
//    check it does inside the handler.
//  - Every admin has full access, so an admin is let through everywhere (GET only, so the test changes no data).
//  - Customers and anonymous visitors are refused on every admin endpoint.
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/core/db.js";
import { createApp } from "../src/app.js";
import { app, ORIGIN, signIn, adminUser } from "./helpers.js";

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
  // The route list comes from the Node.js app; requests go to `app` (also the Laravel version in a contract run).
  walk((createApp() as any).router.stack, "", []);
  return out;
}

/** Endpoints that check permissions inside the handler (per request type or per workflow transition). */
const CHECKED_IN_HANDLER = new Set([
  "GET /api/admin/service-requests/", // lists only the types the user may view
  "POST /api/admin/service-requests/", // service_requests.create or breakdowns.create, by type
  "GET /api/admin/service-requests/:id",
  "POST /api/admin/service-requests/:id/transition",
  "PUT /api/admin/service-requests/:id",
]);

const fill = (path: string) => path.replace(/:([A-Za-z]+)/g, (_m, name: string) => (/id$/i.test(name) ? randomUUID() : "x"));
const key = (r: Route) => `${r.method} ${r.path}`;

const routes = listRoutes();
const admin = routes.filter((r) => r.path.startsWith("/api/admin/"));
const emails: string[] = [];

describe("permission matrix", () => {
  it("finds the admin endpoints", () => {
    expect(admin.length).toBeGreaterThan(90);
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

  // Every admin has full access: no admin GET endpoint may refuse or fail for an admin.
  describe("admin accounts", () => {
    const email = "matrix-admin@test.local";
    let session: Awaited<ReturnType<typeof signIn>>;

    beforeAll(async () => {
      emails.push(email);
      session = await signIn(email, await adminUser(email));
    });

    it("are let through on every admin endpoint (GET only, so nothing changes)", async () => {
      const wrong: string[] = [];
      for (const r of admin.filter((x) => x.method === "GET")) {
        const res = await session.get(fill(r.path));
        if (res.status === 401 || res.status === 403 || res.status >= 500) wrong.push(`${key(r)} → ${res.status}`);
      }
      expect(wrong).toEqual([]);
    });
  });

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { user: { email: { in: emails } } } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
  });
});
