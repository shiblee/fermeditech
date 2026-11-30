// Phase 6c: e-mail template editor and e-mail address change.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { prisma } from "../src/core/db.js";
import { memoryOutbox, processEmailQueue, queueEmail } from "../src/core/mail.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@email-test.local";
let admin: Awaited<ReturnType<typeof signIn>>;
beforeAll(async () => {
  await prisma.emailTemplateTranslation.deleteMany({ where: { template: { key: "service.received" } } });
  await prisma.customer.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  admin = await signIn(`wa${DOMAIN}`, await staffUser(`wa${DOMAIN}`, "website_admin"));
});
afterAll(async () => {
  await prisma.emailTemplateTranslation.deleteMany({ where: { template: { key: "service.received" } } });
  await prisma.customer.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.$disconnect();
});

describe("template editor", () => {
  it("rejects unknown placeholders and uses the saved version until it is reset", async () => {
    const bad = await admin.send("put", "/api/admin/email-templates/service.received/nl", { subject: "Aanvraag {{ref}}", body: "Hallo" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toContain("{{ref}}");
    expect((await admin.send("put", "/api/admin/email-templates/service.received/nl", { subject: "Wij hebben {{reference}} ontvangen", body: "Hoi {{firstName}},\n\nDank voor uw aanvraag." })).status).toBe(200);
    const preview = await admin.send("post", "/api/admin/email-templates/service.received/nl/preview", {});
    expect(preview.body.subject).toBe("Wij hebben SRV-2026-000123 ontvangen");
    expect(preview.body.html).toContain("Dank voor uw aanvraag.");
    const draft = await admin.send("post", "/api/admin/email-templates/service.received/nl/preview", { subject: "Concept {{reference}}", body: "<b>x</b> {{firstName}}" });
    expect(draft.body.html).toContain("&lt;b&gt;x&lt;/b&gt; Jan"); // text is escaped, never raw HTML

    memoryOutbox.length = 0;
    await queueEmail({ to: `x${DOMAIN}`, templateKey: "service.received", locale: "nl", vars: { firstName: "Piet", reference: "SRV-1" } });
    await processEmailQueue(20);
    expect(memoryOutbox.at(-1)?.subject).toBe("Wij hebben SRV-1 ontvangen");
    expect((await admin.send("delete", "/api/admin/email-templates/service.received/nl")).status).toBe(204);
    await queueEmail({ to: `x${DOMAIN}`, templateKey: "service.received", locale: "nl", vars: { firstName: "Piet", reference: "SRV-2" } });
    await processEmailQueue(20);
    expect(memoryOutbox.at(-1)?.subject).toBe("Uw aanvraag SRV-2 is ontvangen");
  });
});

describe("e-mail address change", () => {
  it("is confirmed from the new address, warns the old one and updates the customer record", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
    const user = await prisma.user.create({ data: { email: `old${DOMAIN}`, type: "CUSTOMER", firstName: "Oud", lastName: "Adres", passwordHash: await argon2.hash(PASSWORD), emailVerifiedAt: new Date(), roles: { create: { roleId: role.id } } } });
    await prisma.customer.create({ data: { email: `old${DOMAIN}`, name: "Oud Adres", userId: user.id } });
    const agent = request.agent(app);
    const login = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email: `old${DOMAIN}`, password: PASSWORD });
    const send = (url: string, body: object) => agent.post(url).set("Origin", ORIGIN).set("x-csrf-token", login.body.csrf).send(body);

    expect((await send("/api/auth/email/change", { newEmail: `new${DOMAIN}`, password: "wrong-password-1" })).status).toBe(401);
    memoryOutbox.length = 0;
    expect((await send("/api/auth/email/change", { newEmail: `NEW${DOMAIN}`, password: PASSWORD })).status).toBe(200);
    await processEmailQueue(20);
    const mail = memoryOutbox.find((m) => m.templateKey === "auth.email_change");
    expect(mail?.to).toBe(`new${DOMAIN}`);
    const token = new URL(mail!.vars.actionUrl!).searchParams.get("token");
    expect((await request(app).post("/api/auth/email/confirm").set("Origin", ORIGIN).send({ token })).status).toBe(200);
    expect((await request(app).post("/api/auth/email/confirm").set("Origin", ORIGIN).send({ token })).status).toBe(400);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email).toBe(`new${DOMAIN}`);
    expect((await prisma.customer.findUniqueOrThrow({ where: { userId: user.id } })).email).toBe(`new${DOMAIN}`);
    expect((await agent.get("/api/portal/overview")).status).toBe(401); // signed out everywhere
    await processEmailQueue(20);
    expect(memoryOutbox.find((m) => m.templateKey === "auth.email_changed")?.to).toBe(`old${DOMAIN}`);
  });

  it("does not reveal or take over an address that is already in use", async () => {
    await prisma.user.create({ data: { email: `taken${DOMAIN}`, type: "CUSTOMER", firstName: "T", lastName: "T", passwordHash: "x" } });
    const agent = request.agent(app);
    const login = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email: `new${DOMAIN}`, password: PASSWORD });
    memoryOutbox.length = 0;
    const r = await agent.post("/api/auth/email/change").set("Origin", ORIGIN).set("x-csrf-token", login.body.csrf).send({ newEmail: `taken${DOMAIN}`, password: PASSWORD });
    expect(r.status).toBe(200); // same answer
    await processEmailQueue(20);
    expect(memoryOutbox.some((m) => m.to === `taken${DOMAIN}`)).toBe(false); // but nothing is sent
  });
});
