// Phase 5b: quotations — totals, approval, frozen PDF, public link acceptance, revisions, expiry, portal.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { prisma } from "../src/core/db.js";
import { memoryOutbox, processEmailQueue } from "../src/core/mail.js";
import { computeTotals } from "../src/modules/quotations/service.js";
import { expireQuotations } from "../src/modules/quotations/routes.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@quote-test.local";
async function cleanup() {
  const customers = await prisma.customer.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  const ids = customers.map((c) => c.id);
  await prisma.quotation.deleteMany({ where: { customerId: { in: ids } } });
  await prisma.serviceRequest.deleteMany({ where: { customerId: { in: ids } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.emailLog.deleteMany({ where: { recipient: { endsWith: DOMAIN } } });
}

const lines = [
  { description: "Zuurstofconcentrator Perfecto2 V", quantity: 2, unitPriceCents: 10_000, vatRateBp: 2100, discountBp: 1000, unit: "PIECE" },
  { description: "Onderhoudsbeurt", quantity: 1, unitPriceCents: 5_000, vatRateBp: 900, unit: "PIECE" },
];

let sales: Awaited<ReturnType<typeof signIn>>;
let drafter: Awaited<ReturnType<typeof signIn>>;
let customerId = "";

beforeAll(async () => {
  await cleanup();
  sales = await signIn(`sales${DOMAIN}`, await staffUser(`sales${DOMAIN}`, "sales_executive"));
  drafter = await signIn(`svc${DOMAIN}`, await staffUser(`svc${DOMAIN}`, "service_manager"));
  customerId = (await prisma.customer.create({ data: { email: `klant${DOMAIN}`, name: "Klaas Klant", street: "Kade 1", postalCode: "1000 AA", city: "Amsterdam" } })).id;
});
afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

async function draft(extra: object = {}) {
  const c = await drafter.send("post", "/api/admin/quotations", { customerId, title: "Nieuwe concentrator", ...extra });
  expect(c.status).toBe(201);
  const put = await drafter.send("put", `/api/admin/quotations/${c.body.id}`, { title: "Nieuwe concentrator", introText: "Zoals besproken.", internalNote: "Marge 18% — intern", validUntil: new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10), locale: "nl", items: lines });
  expect(put.status).toBe(200);
  return c.body as { id: string; reference: string };
}

describe("quotation totals", () => {
  it("applies line discounts and rounds VAT per line", () => {
    const t = computeTotals(lines.map((l) => ({ productId: null, discountBp: 0, ...l })));
    expect(t.subtotalCents).toBe(23_000); // 2 × 100 − 10 % + 50
    expect(t.discountCents).toBe(2_000);
    expect(t.vatCents).toBe(3_780 + 450);
    expect(t.totalCents).toBe(27_230);
    expect(t.vatByRate).toEqual([{ bp: 2100, base: 18_000, vat: 3_780 }, { bp: 900, base: 5_000, vat: 450 }]);
  });
});

describe("quotation workflow", () => {
  let q: { id: string; reference: string };
  let token = "";

  it("rejects VAT rates that are not configured", async () => {
    const c = await drafter.send("post", "/api/admin/quotations", { customerId, title: "x" });
    const r = await drafter.send("put", `/api/admin/quotations/${c.body.id}`, { title: "x", validUntil: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), locale: "nl", items: [{ ...lines[0], vatRateBp: 1900 }] });
    expect(r.status).toBe(400);
  });

  it("needs approval rights to send, then freezes the PDF and e-mails a link", async () => {
    q = await draft();
    expect((await drafter.send("post", `/api/admin/quotations/${q.id}/transition`, { to: "SENT" })).status).toBe(409); // not approved yet
    expect((await drafter.send("post", `/api/admin/quotations/${q.id}/transition`, { to: "PENDING_APPROVAL" })).status).toBe(200);
    expect((await drafter.send("post", `/api/admin/quotations/${q.id}/transition`, { to: "SENT" })).status).toBe(403);
    memoryOutbox.length = 0;
    expect((await sales.send("post", `/api/admin/quotations/${q.id}/transition`, { to: "SENT" })).status).toBe(200);
    const stored = await prisma.quotation.findUniqueOrThrow({ where: { id: q.id } });
    expect(stored.pdfKey).toBeTruthy();
    expect(stored.totalCents).toBe(27_230);
    expect((await drafter.send("put", `/api/admin/quotations/${q.id}`, { title: "x", validUntil: "2030-01-01", locale: "nl", items: [] })).status).toBe(409); // sent = frozen
    await processEmailQueue(50);
    const mail = memoryOutbox.find((m) => m.templateKey === "quotation.sent");
    expect(mail?.text).toMatch(/€\s272,30/);
    token = new URL(mail!.vars.actionUrl!).pathname.split("/").pop()!;
    expect(token.length).toBeGreaterThanOrEqual(24);
  });

  it("serves the customer view and PDF without internal data", async () => {
    const r = await request(app).get(`/api/public/quotations/${token}`);
    expect(r.status).toBe(200);
    expect(r.body.totals.totalCents).toBe(27_230);
    expect(JSON.stringify(r.body)).not.toContain("Marge");
    const pdf = await request(app).get(`/api/public/quotations/${token}/pdf`).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on("data", (d: Buffer) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
    expect((await request(app).get("/api/public/quotations/aaaaaaaaaaaaaaaaaaaaaaaaaaaa")).status).toBe(404);
  });

  it("accepts once via the link and informs the author", async () => {
    const send = (body: object) => request(app).post(`/api/public/quotations/${token}/decision`).set("Origin", ORIGIN).send(body);
    expect((await send({ decision: "ACCEPTED", name: "Klaas Klant" })).status).toBe(400); // must tick "agree"
    memoryOutbox.length = 0;
    expect((await send({ decision: "ACCEPTED", name: "Klaas Klant", agree: true, note: "Graag levering in januari" })).status).toBe(200);
    expect((await send({ decision: "DECLINED", name: "Iemand anders" })).status).toBe(409);
    const stored = await prisma.quotation.findUniqueOrThrow({ where: { id: q.id } });
    expect(stored.status).toBe("ACCEPTED");
    expect(stored.decisionName).toBe("Klaas Klant");
    await processEmailQueue(50);
    expect(memoryOutbox.find((m) => m.templateKey === "quotation.decided")?.to).toBe(`svc${DOMAIN}`);
  });

  it("revises a sent quotation into a new version and retires the old link", async () => {
    const v1 = await draft();
    await drafter.send("post", `/api/admin/quotations/${v1.id}/transition`, { to: "PENDING_APPROVAL" });
    await sales.send("post", `/api/admin/quotations/${v1.id}/transition`, { to: "SENT", sendEmail: false });
    const oldToken = (await prisma.quotation.findUniqueOrThrow({ where: { id: v1.id } })).publicToken!;
    const r = await sales.send("post", `/api/admin/quotations/${v1.id}/transition`, { to: "REVISED" });
    expect(r.status).toBe(200);
    const v2 = await prisma.quotation.findUniqueOrThrow({ where: { id: r.body.id }, include: { items: true } });
    expect(v2.version).toBe(2);
    expect(v2.status).toBe("DRAFT");
    expect(v2.reference).toBe(`${v1.reference}-V2`);
    expect(v2.items).toHaveLength(2);
    const answer = await request(app).post(`/api/public/quotations/${oldToken}/decision`).set("Origin", ORIGIN).send({ decision: "ACCEPTED", name: "K", agree: true });
    expect(answer.status).toBe(409);
    const detail = await sales.get(`/api/admin/quotations/${v2.id}`);
    expect(detail.body.versions.map((v: { version: number }) => v.version)).toEqual([1, 2]);
  });

  it("expires sent quotations past their validity date", async () => {
    const x = await draft();
    await drafter.send("post", `/api/admin/quotations/${x.id}/transition`, { to: "PENDING_APPROVAL" });
    await sales.send("post", `/api/admin/quotations/${x.id}/transition`, { to: "SENT", sendEmail: false });
    await prisma.quotation.update({ where: { id: x.id }, data: { validUntil: new Date(Date.now() - 3 * 86_400_000) } });
    expect(await expireQuotations()).toBeGreaterThanOrEqual(1);
    expect((await prisma.quotation.findUniqueOrThrow({ where: { id: x.id } })).status).toBe("EXPIRED");
  });
});

describe("service request integration and portal", () => {
  it("moves a service request through the quotation steps", async () => {
    const sr = await prisma.serviceRequest.create({ data: { reference: `SRV-TEST-${Date.now()}`, type: "REPAIR", status: "UNDER_REVIEW", customerId, issueDescription: "Compressor defect" } });
    const q = await draft({ sourceType: "SERVICE", sourceId: sr.id });
    expect((await prisma.serviceRequest.findUniqueOrThrow({ where: { id: sr.id } })).status).toBe("QUOTATION");
    await drafter.send("post", `/api/admin/quotations/${q.id}/transition`, { to: "PENDING_APPROVAL" });
    await sales.send("post", `/api/admin/quotations/${q.id}/transition`, { to: "SENT", sendEmail: false });
    expect((await prisma.serviceRequest.findUniqueOrThrow({ where: { id: sr.id } })).status).toBe("CUSTOMER_APPROVAL");
  });

  it("shows portal customers only their own sent quotations", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
    const user = await prisma.user.create({ data: { email: `klant${DOMAIN}`, type: "CUSTOMER", firstName: "Klaas", lastName: "Klant", passwordHash: await argon2.hash(PASSWORD), emailVerifiedAt: new Date(), roles: { create: { roleId: role.id } } } });
    await prisma.customer.update({ where: { id: customerId }, data: { userId: user.id } });
    const agent = request.agent(app);
    const login = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email: `klant${DOMAIN}`, password: PASSWORD });
    const list = await agent.get("/api/portal/quotations");
    expect(list.status).toBe(200);
    expect(list.body.items.every((q: { status: string }) => q.status !== "DRAFT")).toBe(true);
    const draftOnly = await prisma.quotation.findFirstOrThrow({ where: { customerId, status: "DRAFT" } });
    expect((await agent.get(`/api/portal/quotations/${draftOnly.id}`)).status).toBe(404);
    const open = await draft();
    await drafter.send("post", `/api/admin/quotations/${open.id}/transition`, { to: "PENDING_APPROVAL" });
    await sales.send("post", `/api/admin/quotations/${open.id}/transition`, { to: "SENT", sendEmail: false });
    const dec = await agent.post(`/api/portal/quotations/${open.id}/decision`).set("Origin", ORIGIN).set("x-csrf-token", login.body.csrf).send({ decision: "DECLINED", name: "Klaas Klant", note: "Te duur" });
    expect(dec.status).toBe(200);
    expect((await prisma.quotation.findUniqueOrThrow({ where: { id: open.id } })).status).toBe("DECLINED");
  });
});
