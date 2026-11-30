import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { app, ORIGIN, signIn, staffUser } from "./helpers.js";

const valid = () => ({
  type: "CONTACT", locale: "nl", source: "/nl/contact", privacyAck: true, website: "", startedAt: Date.now() - 10_000,
  firstName: "Jan", lastName: "Jansen", email: "jan@example.test", phone: "06 12345678", organization: "Zorg BV",
  address: "Straat 1", postalCode: "1234 AB", subject: "Vraag over onderhoud", message: "Wanneer kunt u langskomen?",
});
const submit = (body: object, ip = "10.0.0.1") => request(app).post("/api/public/inquiries").set("Origin", ORIGIN).set("X-Forwarded-For", ip).send(body);

beforeAll(async () => {
  await prisma.inquiryNote.deleteMany({});
  await prisma.inquiry.deleteMany({});
  await prisma.customer.deleteMany({ where: { email: { endsWith: "@example.test" } } });
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("public inquiry form", () => {
  it("stores a valid inquiry with a reference and one customer per e-mail", async () => {
    const a = await submit(valid());
    expect(a.status).toBe(201);
    expect(a.body.reference).toMatch(/^INQ-\d{4}-\d{6}$/);
    const b = await submit({ ...valid(), email: "JAN@example.test", subject: "Tweede vraag" });
    expect(b.status).toBe(201);
    expect(b.body.reference).not.toBe(a.body.reference);
    expect(await prisma.customer.count({ where: { email: "jan@example.test" } })).toBe(1);
    const stored = await prisma.inquiry.findUniqueOrThrow({ where: { reference: a.body.reference } });
    expect(stored.status).toBe("NEW");
    expect(stored.privacyAckAt).toBeTruthy();
    expect((stored.payload as Record<string, string>).organization).toBe("Zorg BV");
  });

  it("requires e-mail, subject, message and the privacy acknowledgement", async () => {
    const r = await submit({ ...valid(), email: "nope", subject: "", message: "", privacyAck: false });
    expect(r.status).toBe(400);
    const paths = r.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["email", "subject", "message", "privacyAck"]));
  });

  it("silently drops honeypot and too-fast submissions", async () => {
    const before = await prisma.inquiry.count();
    expect((await submit({ ...valid(), website: "http://spam" })).body.reference).toBeNull();
    expect((await submit({ ...valid(), startedAt: Date.now() })).body.reference).toBeNull();
    expect(await prisma.inquiry.count()).toBe(before);
  });

  it("rejects cross-origin posts", async () => {
    const r = await request(app).post("/api/public/inquiries").set("Origin", "https://evil.example").send(valid());
    expect(r.status).toBe(403);
  });
});

describe("CRM", () => {
  it("lets support staff work the inquiry through the workflow and blocks other roles", async () => {
    const support = await signIn("support@crm.test.local", await staffUser("support@crm.test.local", "support_executive"));
    const translator = await signIn("tr@crm.test.local", await staffUser("tr@crm.test.local", "translator"));
    expect((await translator.get("/api/admin/inquiries")).status).toBe(403);

    const list = await support.get("/api/admin/inquiries");
    expect(list.status).toBe(200);
    const id = list.body.items[0].id;
    expect((await support.send("post", `/api/admin/inquiries/${id}/transition`, { to: "CLOSED" })).status).toBe(200); // NEW → CLOSED allowed
    expect((await support.send("post", `/api/admin/inquiries/${id}/transition`, { to: "CONVERTED" })).status).toBe(409); // not allowed from CLOSED
    expect((await support.send("post", `/api/admin/inquiries/${id}/notes`, { body: "Teruggebeld", kind: "CALL" })).status).toBe(201);
    const detail = await support.get(`/api/admin/inquiries/${id}`);
    expect(detail.body.notes.map((n: { kind: string }) => n.kind)).toEqual(expect.arrayContaining(["STATUS", "CALL"]));
    expect(await prisma.auditLog.count({ where: { action: "inquiry.view", entityId: id } })).toBeGreaterThan(0);
  });
});

describe("partners", () => {
  it("serves visible partners only, in order, and protects logos from deletion", async () => {
    const media = await prisma.media.create({ data: { storageKey: `test-logo-${Date.now()}.png`, originalName: "logo.png", mimeType: "image/png", sizeBytes: 10, checksum: "x", visibility: "PUBLIC" } });
    await prisma.partner.deleteMany({ where: { name: { startsWith: "Test " } } });
    await prisma.partner.createMany({ data: [
      { name: "Test B", logoId: media.id, sortOrder: 2 },
      { name: "Test A", logoId: media.id, sortOrder: 1 },
      { name: "Test Hidden", logoId: media.id, sortOrder: 3, isVisible: false },
    ] });
    const r = await request(app).get("/api/public/partners");
    const names = r.body.items.map((p: { name: string }) => p.name).filter((n: string) => n.startsWith("Test "));
    expect(names).toEqual(["Test A", "Test B"]);
    const admin = await signIn("pa@crm.test.local", await staffUser("pa@crm.test.local", "website_admin"));
    expect((await admin.send("delete", `/api/admin/media/${media.id}`)).status).toBe(409);
  });
});

describe("inquiry conversion", () => {
  it("turns an inquiry into a linked service request or a draft quotation", async () => {
    const secret = await staffUser("convert@example.test", "super_admin");
    const s = await signIn("convert@example.test", secret);
    const make = async (subject: string) => {
      const customer = await prisma.customer.upsert({ where: { email: "conv@example.test" }, create: { email: "conv@example.test", name: "Conv Klant" }, update: {} });
      return prisma.inquiry.create({ data: { reference: `INQ-T-${Date.now()}-${subject.length}`, type: "MAINTENANCE", source: "test", status: "NEW", customerId: customer.id, subject, message: "Graag onderhoud", locale: "nl", privacyAckAt: new Date(), payload: { address: "Straat 1", postalCode: "1000 AA", phone: "0612345678" } } });
    };
    const a = await make("Onderhoud concentrator");
    const r = await s.send("post", `/api/admin/inquiries/${a.id}/convert`, { to: "SERVICE", serviceType: "MAINTENANCE" });
    expect(r.status).toBe(201);
    expect(r.body.reference).toMatch(/^SRV-/);
    const sr = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(sr.inquiryId).toBe(a.id);
    expect(sr.issueDescription).toContain("Graag onderhoud");
    expect((await prisma.inquiry.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("CONVERTED");
    expect((await s.send("post", `/api/admin/inquiries/${a.id}/convert`, { to: "SERVICE" })).status).toBe(409);

    const b = await make("Offerte gevraagd");
    const q = await s.send("post", `/api/admin/inquiries/${b.id}/convert`, { to: "QUOTATION" });
    expect(q.status).toBe(201);
    expect((await prisma.quotation.findUniqueOrThrow({ where: { id: q.body.id } })).status).toBe("DRAFT");
    await prisma.serviceRequest.deleteMany({ where: { inquiryId: a.id } });
    await prisma.quotation.deleteMany({ where: { id: q.body.id } });
  });
});
