// Phase 6c: e-mail template editor and e-mail address change.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { memoryOutbox, processEmailQueue, queueEmail } from "../src/core/mail.js";
import { app, ORIGIN, PASSWORD, signIn, adminUser } from "./helpers.js";

const DOMAIN = "@email-test.local";
let admin: Awaited<ReturnType<typeof signIn>>;
beforeAll(async () => {
  await prisma.emailTemplateTranslation.deleteMany({ where: { template: { key: "service.received" } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  admin = await signIn(`wa${DOMAIN}`, await adminUser(`wa${DOMAIN}`));
});
afterAll(async () => {
  await prisma.emailTemplateTranslation.deleteMany({ where: { template: { key: "service.received" } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.$disconnect();
});

describe("template editor", () => {
  it("rejects unknown placeholders and uses the saved version until it is reset", async () => {
    const bad = await admin.send("put", "/api/admin/email-templates/service.received/nl", { subject: "Aanvraag {{ref}}", body: "Hallo" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toContain("{{ref}}");
    expect((await admin.send("put", "/api/admin/email-templates/service.received/nl", { subject: "Wij hebben {{reference}} ontvangen", body: "Hoi {{name}},\n\nDank voor uw aanvraag." })).status).toBe(200);
    const preview = await admin.send("post", "/api/admin/email-templates/service.received/nl/preview", {});
    expect(preview.body.subject).toBe("Wij hebben SRV-2026-000123 ontvangen");
    expect(preview.body.html).toContain("Dank voor uw aanvraag.");
    const draft = await admin.send("post", "/api/admin/email-templates/service.received/nl/preview", { subject: "Concept {{reference}}", body: "<b>x</b> {{name}}" });
    expect(draft.body.html).toContain("&lt;b&gt;x&lt;/b&gt; Jan"); // text is escaped, never raw HTML

    memoryOutbox.length = 0;
    await queueEmail({ to: `x${DOMAIN}`, templateKey: "service.received", locale: "nl", vars: { name: "Piet", reference: "SRV-1" } });
    await processEmailQueue(20);
    expect(memoryOutbox.at(-1)?.subject).toBe("Wij hebben SRV-1 ontvangen");
    expect((await admin.send("delete", "/api/admin/email-templates/service.received/nl")).status).toBe(204);
    await queueEmail({ to: `x${DOMAIN}`, templateKey: "service.received", locale: "nl", vars: { name: "Piet", reference: "SRV-2" } });
    await processEmailQueue(20);
    expect(memoryOutbox.at(-1)?.subject).toBe("Uw aanvraag SRV-2 is ontvangen");
  });
});

describe("e-mail address change", () => {
  let secret: string;
  it("is confirmed from the new address, warns the old one and signs the admin out", async () => {
    secret = await adminUser(`old${DOMAIN}`);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: `old${DOMAIN}` } });
    const me = await signIn(`old${DOMAIN}`, secret);

    expect((await me.send("post", "/api/auth/email/change", { newEmail: `new${DOMAIN}`, password: "wrong-password-1" })).status).toBe(401);
    memoryOutbox.length = 0;
    expect((await me.send("post", "/api/auth/email/change", { newEmail: `NEW${DOMAIN}`, password: PASSWORD })).status).toBe(200);
    await processEmailQueue(20);
    const mail = memoryOutbox.find((m) => m.templateKey === "auth.email_change");
    expect(mail?.to).toBe(`new${DOMAIN}`);
    expect(mail!.vars.actionUrl).toContain("/admin/confirm-email");
    const token = new URL(mail!.vars.actionUrl!).searchParams.get("token");
    expect((await request(app).post("/api/auth/email/confirm").set("Origin", ORIGIN).send({ token })).status).toBe(200);
    expect((await request(app).post("/api/auth/email/confirm").set("Origin", ORIGIN).send({ token })).status).toBe(400);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email).toBe(`new${DOMAIN}`);
    expect((await me.get("/api/auth/me")).body.user ?? null).toBeNull(); // signed out everywhere
    await processEmailQueue(20);
    expect(memoryOutbox.find((m) => m.templateKey === "auth.email_changed")?.to).toBe(`old${DOMAIN}`);
  });

  it("refuses a new e-mail address that is already in use, without taking it over", async () => {
    await prisma.user.create({ data: { email: `taken${DOMAIN}`, type: "ADMIN", name: "T T", passwordHash: "x" } });
    const me = await signIn(`new${DOMAIN}`, secret);
    memoryOutbox.length = 0;
    const r = await me.send("post", "/api/auth/email/change", { newEmail: `TAKEN${DOMAIN}`, password: PASSWORD });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("EMAIL_IN_USE");
    expect(r.body.error.details[0].path).toBe("newEmail");
    await processEmailQueue(20);
    expect(memoryOutbox.some((m) => m.to === `taken${DOMAIN}`)).toBe(false); // nothing is sent
  });
});
