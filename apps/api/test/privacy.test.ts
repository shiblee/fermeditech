// Phase 6e: data subject requests — verification, export, erasure that keeps legally required records.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { prisma } from "../src/core/db.js";
import { memoryOutbox, processEmailQueue } from "../src/core/mail.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@privacy-test.local";
let customerId = "";
let userId = "";

async function cleanup() {
  await prisma.privacyRequest.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  const cs = await prisma.customer.findMany({ where: { OR: [{ email: { endsWith: DOMAIN } }, { name: "Anonymised customer", email: { contains: "invalid.local" } }] }, select: { id: true } });
  const ids = cs.map((c) => c.id);
  await prisma.quotation.deleteMany({ where: { customerId: { in: ids } } });
  await prisma.inquiry.deleteMany({ where: { customerId: { in: ids } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { OR: [{ email: { endsWith: DOMAIN } }, { email: { startsWith: "user-anonymised-" } }] } });
}
beforeAll(async () => {
  await cleanup();
  const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
  const user = await prisma.user.create({ data: { email: `eva${DOMAIN}`, type: "CUSTOMER", firstName: "Eva", lastName: "Privé", phone: "0611111111", passwordHash: await argon2.hash(PASSWORD), emailVerifiedAt: new Date(), roles: { create: { roleId: role.id } } } });
  userId = user.id;
  const c = await prisma.customer.create({ data: { email: `eva${DOMAIN}`, name: "Eva Privé", phone: "0611111111", street: "Geheimstraat 1", userId: user.id } });
  customerId = c.id;
  await prisma.inquiry.create({ data: { reference: `INQ-P-${Date.now()}`, type: "CONTACT", source: "t", status: "CLOSED", customerId, subject: "Mijn medicatie", message: "Ik gebruik 2 l/min zuurstof", privacyAckAt: new Date(), payload: { phone: "0611111111" } } });
  await prisma.quotation.create({ data: { reference: `QUO-P-${Date.now()}`, customerId, sourceType: "SALES", status: "ACCEPTED", validUntil: new Date(), subtotalCents: 10_000, vatCents: 2_100, totalCents: 12_100 } });
});
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

describe("public requests", () => {
  it("answer the same for unknown addresses and only proceed after e-mail verification", async () => {
    memoryOutbox.length = 0;
    const send = (email: string) => request(app).post("/api/public/privacy-requests").set("Origin", ORIGIN).send({ type: "ACCESS", email, locale: "nl", startedAt: Date.now() - 10_000 });
    expect((await send(`unknown${DOMAIN}`)).body).toEqual({ ok: true });
    expect((await send(`eva${DOMAIN}`)).body).toEqual({ ok: true });
    await processEmailQueue(20);
    const mail = memoryOutbox.find((m) => m.to === `eva${DOMAIN}` && m.templateKey === "privacy.verify");
    const token = new URL(mail!.vars.actionUrl!).searchParams.get("token");
    const r = await prisma.privacyRequest.findFirstOrThrow({ where: { email: `eva${DOMAIN}` } });
    expect(r.status).toBe("RECEIVED");
    expect(r.dueAt.getTime() - r.createdAt.getTime()).toBeGreaterThan(27 * 86_400_000);
    expect((await request(app).post("/api/public/privacy-requests/verify").set("Origin", ORIGIN).send({ token })).status).toBe(200);
    expect((await prisma.privacyRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("IDENTITY_VERIFIED");
  });
});

describe("portal self-service", () => {
  it("exports the customer's own data without secrets", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email: `eva${DOMAIN}`, password: PASSWORD });
    const r = await agent.get("/api/portal/privacy/export");
    expect(r.status).toBe(200);
    const data = JSON.parse(r.text);
    expect(data.customer.email).toBe(`eva${DOMAIN}`);
    expect(data.inquiries).toHaveLength(1);
    expect(r.text).not.toContain("passwordHash");
    expect(r.text).not.toContain("argon2");
  });
});

describe("erasure", () => {
  it("anonymises personal data, keeps the accounting record and closes the account", async () => {
    const support = await signIn(`sup${DOMAIN}`, await staffUser(`sup${DOMAIN}`, "support_executive"));
    const admin = await signIn(`sa${DOMAIN}`, await staffUser(`sa${DOMAIN}`, "super_admin"));
    const agent = request.agent(app);
    const login = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email: `eva${DOMAIN}`, password: PASSWORD });
    const req = await agent.post("/api/portal/privacy/requests").set("Origin", ORIGIN).set("x-csrf-token", login.body.csrf).send({ type: "ERASURE" });
    expect(req.status).toBe(201);
    const r = await prisma.privacyRequest.findUniqueOrThrow({ where: { reference: req.body.reference } });

    expect((await support.send("post", `/api/admin/privacy/${r.id}/erase`, { confirm: `eva${DOMAIN}` })).status).toBe(403);
    expect((await admin.send("post", `/api/admin/privacy/${r.id}/erase`, { confirm: "wrong" })).status).toBe(400);
    expect((await admin.send("post", `/api/admin/privacy/${r.id}/export`)).status).toBe(200);
    const erased = await admin.send("post", `/api/admin/privacy/${r.id}/erase`, { confirm: `eva${DOMAIN}` });
    expect(erased.status).toBe(200);
    expect(erased.body.inquiries).toBe(1);

    const c = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    expect(c.name).toBe("Anonymised customer");
    expect(c.phone).toBeNull();
    expect(c.street).toBeNull();
    expect(c.anonymizedAt).toBeTruthy();
    expect((await prisma.inquiry.findFirstOrThrow({ where: { customerId } })).message).not.toContain("zuurstof");
    expect(await prisma.quotation.count({ where: { customerId } })).toBe(1); // accounting record kept
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).isActive).toBe(false);
    expect((await agent.get("/api/portal/overview")).status).toBe(401);
    expect((await request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email: `eva${DOMAIN}`, password: PASSWORD })).status).toBe(401);

    memoryOutbox.length = 0;
    expect((await admin.send("post", `/api/admin/privacy/${r.id}/status`, { to: "COMPLETED" })).status).toBe(400); // outcome required
    expect((await admin.send("post", `/api/admin/privacy/${r.id}/status`, { to: "COMPLETED", resolution: "Uw gegevens zijn verwijderd. Offertes bewaren wij 7 jaar zonder uw naam (wettelijke plicht)." })).status).toBe(200);
    await processEmailQueue(20);
    expect(memoryOutbox.find((m) => m.templateKey === "privacy.update")?.to).toBe(`eva${DOMAIN}`);
  });
});
