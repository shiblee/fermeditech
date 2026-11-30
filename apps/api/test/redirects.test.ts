// Phase 6b: redirects — automatic on address change, single hop (no chains/loops), import, hits.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { upsertRedirect } from "../src/modules/redirects/routes.js";
import { app, ORIGIN, signIn, staffUser } from "./helpers.js";

let admin: Awaited<ReturnType<typeof signIn>>;
beforeAll(async () => {
  await prisma.redirect.deleteMany({ where: { fromPath: { startsWith: "/test-" } } });
  admin = await signIn("redir@redirect-test.local", await staffUser("redir@redirect-test.local", "website_admin"));
});
afterAll(async () => {
  await prisma.redirect.deleteMany({ where: { OR: [{ fromPath: { startsWith: "/test-" } }, { fromPath: { startsWith: "/nl/test-redirect" } }] } });
  await prisma.page.deleteMany({ where: { translations: { some: { slug: { startsWith: "test-redirect" } } } } });
  await prisma.user.deleteMany({ where: { email: "redir@redirect-test.local" } });
  await prisma.$disconnect();
});

describe("redirect rules", () => {
  it("collapses chains and drops loops", async () => {
    await upsertRedirect(prisma, "/test-a", "/test-b", "MANUAL");
    await upsertRedirect(prisma, "/test-b", "/test-c", "MANUAL");
    expect((await prisma.redirect.findUniqueOrThrow({ where: { fromPath: "/test-a" } })).toPath).toBe("/test-c"); // a → c, not a → b → c
    await upsertRedirect(prisma, "/test-c", "/test-a", "MANUAL"); // renamed back: c is no longer a target, a is live
    expect(await prisma.redirect.findUnique({ where: { fromPath: "/test-a" } })).toBeNull();
    expect((await prisma.redirect.findUniqueOrThrow({ where: { fromPath: "/test-c" } })).toPath).toBe("/test-a");
    expect(await prisma.redirect.count({ where: { fromPath: { startsWith: "/test-" }, toPath: { equals: prisma.redirect.fields.fromPath } } })).toBe(0);
  });

  it("validates, imports in bulk and counts hits", async () => {
    expect((await admin.send("post", "/api/admin/redirects", { fromPath: "/test-x", toPath: "/test-x" })).status).toBe(400);
    const imp = await admin.send("post", "/api/admin/redirects/import", { text: "from,to\n/test-old-1,/nl/contact\n/test-old-2;/nl/diensten;302\nnot-valid\n" });
    expect(imp.body.imported).toBe(2);
    expect(imp.body.errors).toHaveLength(1);
    const map = await request(app).get("/api/public/redirects/map");
    expect(map.body.redirects["/test-old-2"]).toEqual(["/nl/diensten", 302]);
    await request(app).post("/api/public/redirects/hit").set("Origin", ORIGIN).send({ path: "/test-old-1/" });
    expect((await prisma.redirect.findUniqueOrThrow({ where: { fromPath: "/test-old-1" } })).hits).toBe(1);
  });
});

describe("automatic redirects", () => {
  it("are created when a live page changes its address, and never shadow a live page", async () => {
    const c = await admin.send("post", "/api/admin/pages", { template: "default", locale: "nl", title: "Test redirect", slug: "test-redirect-oud" });
    expect(c.status).toBe(201);
    const id = c.body.id;
    const save = (slug: string) => admin.send("put", `/api/admin/pages/${id}/translations/nl`, { title: "Test redirect", slug, seo: {}, sections: [{ type: "richText", data: { title: "", html: "<p>Inhoud</p>" } }] });
    expect((await save("test-redirect-oud")).status).toBe(200);
    // Draft: no redirect needed.
    expect((await save("test-redirect-concept")).status).toBe(200);
    expect(await prisma.redirect.findUnique({ where: { fromPath: "/nl/test-redirect-oud" } })).toBeNull();
    expect((await admin.send("post", `/api/admin/pages/${id}/translations/nl/transition`, { to: "PUBLISHED" })).status).toBe(200);
    expect((await save("test-redirect-nieuw")).body.staged).toBe(true); // live: staged until published
    expect(await prisma.redirect.findUnique({ where: { fromPath: "/nl/test-redirect-concept" } })).toBeNull();
    expect((await admin.send("post", `/api/admin/pages/${id}/translations/nl/draft/publish`)).status).toBe(200);
    expect((await prisma.redirect.findUniqueOrThrow({ where: { fromPath: "/nl/test-redirect-concept" } })).toPath).toBe("/nl/test-redirect-nieuw");
    expect((await admin.send("post", "/api/admin/redirects", { fromPath: "/nl/test-redirect-nieuw", toPath: "/nl/contact" })).status).toBe(409); // live page
  });
});
