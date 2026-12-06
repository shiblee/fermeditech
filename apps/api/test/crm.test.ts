import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { app, ORIGIN, signIn, adminUser } from "./helpers.js";

const valid = () => ({
  type: "CONTACT", locale: "nl", source: "/nl/contact", privacyAck: true, website: "", startedAt: Date.now() - 10_000,
  firstName: "Jan", lastName: "Jansen", email: "jan@example.test", phone: "06 12345678", organization: "Zorg BV",
  address: "Straat 1", postalCode: "1234 AB", subject: "Vraag over onderhoud", message: "Wanneer kunt u langskomen?",
});
const submit = (body: object, ip = "10.0.0.1") => request(app).post("/api/public/inquiries").set("Origin", ORIGIN).set("X-Forwarded-For", ip).send(body);

beforeAll(async () => {
  await prisma.inquiryNote.deleteMany({});
  await prisma.inquiry.deleteMany({});
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("public inquiry form", () => {
  it("stores a valid inquiry with a reference and the sender's details on it", async () => {
    const a = await submit(valid());
    expect(a.status).toBe(201);
    expect(a.body.reference).toMatch(/^INQ-\d{4}-\d{6}$/);
    const b = await submit({ ...valid(), email: "JAN@example.test", subject: "Tweede vraag" });
    expect(b.status).toBe(201);
    expect(b.body.reference).not.toBe(a.body.reference);
    const stored = await prisma.inquiry.findUniqueOrThrow({ where: { reference: a.body.reference } });
    expect(stored).toMatchObject({ contactName: "Jan Jansen", contactEmail: "jan@example.test", contactPhone: "06 12345678" });
    expect(await prisma.inquiry.count({ where: { contactEmail: "jan@example.test" } })).toBe(2);
    expect(stored.status).toBe("NEW");
    expect(stored.privacyAckAt).toBeTruthy();
    expect((stored.payload as Record<string, string>).organization).toBe("Zorg BV");
  });

  it("requires e-mail, subject and message", async () => {
    const r = await submit({ ...valid(), email: "nope", subject: "", message: "" });
    expect(r.status).toBe(400);
    const paths = r.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["email", "subject", "message"]));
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
  it("shows an admin the message and lets them set a status, nothing else", async () => {
    const admin = await signIn("support@crm.test.local", await adminUser("support@crm.test.local"));
    const list = await admin.get("/api/admin/inquiries");
    expect(list.status).toBe(200);
    const id = list.body.items[0].id;
    const detail = await admin.get(`/api/admin/inquiries/${id}`);
    expect(detail.body.message).toBeTruthy();
    expect(detail.body).not.toHaveProperty("notes");
    expect(await prisma.auditLog.count({ where: { action: "inquiry.view", entityId: id } })).toBeGreaterThan(0);

    for (const status of ["RESOLVED", "CLOSED", "INVALID", "NEW"]) {
      expect((await admin.send("put", `/api/admin/inquiries/${id}/status`, { status })).status).toBe(200);
      expect((await prisma.inquiry.findUniqueOrThrow({ where: { id } })).status).toBe(status);
    }
    expect((await admin.send("put", `/api/admin/inquiries/${id}/status`, { status: "IN_PROGRESS" })).status).toBe(400);
    expect((await admin.send("put", `/api/admin/inquiries/${id}/status`, { status: "SPAM" })).status).toBe(200);
    expect((await admin.get("/api/admin/inquiries")).body.items.map((x: { id: string }) => x.id)).not.toContain(id); // spam hidden by default
    expect((await admin.get("/api/admin/inquiries?status=SPAM")).body.items.map((x: { id: string }) => x.id)).toContain(id);
    const log = (await admin.get(`/api/admin/inquiries/${id}`)).body.history as { from: string; to: string; by: string }[];
    expect(log.slice(-5).map((h) => `${h.from}>${h.to}`)).toEqual(["NEW>RESOLVED", "RESOLVED>CLOSED", "CLOSED>INVALID", "INVALID>NEW", "NEW>SPAM"]);
    expect(log.at(-1)!.by).toBe("Test Admin");
    for (const gone of ["transition", "notes", "convert"]) expect((await admin.send("post", `/api/admin/inquiries/${id}/${gone}`, {})).status).toBe(404);
  });

  it("a status change can carry a note and be e-mailed to the sender", async () => {
    const admin = await signIn("support@crm.test.local", await adminUser("support@crm.test.local"));
    const id = (await admin.get("/api/admin/inquiries?status=SPAM")).body.items[0].id;
    expect((await admin.send("put", `/api/admin/inquiries/${id}/status`, { status: "RESOLVED", note: "Called back, all sorted.", notifyCustomer: true })).status).toBe(200);
    expect((await admin.send("put", `/api/admin/inquiries/${id}/status`, { status: "RESOLVED", note: "Internal only." })).status).toBe(200);
    const log = (await admin.get(`/api/admin/inquiries/${id}`)).body.history as { from: string; to: string; note: string | null; notified: boolean }[];
    expect(log.slice(-2)).toMatchObject([
      { from: "SPAM", to: "RESOLVED", note: "Called back, all sorted.", notified: true },
      { from: "RESOLVED", to: "RESOLVED", note: "Internal only.", notified: false },
    ]);
    expect(await prisma.emailLog.count({ where: { templateKey: "inquiry.update", relatedId: id } })).toBe(1);
  });
});

describe("Tailored advice", () => {
  it("lists advice-form requests in their own section and keeps them out of Contact", async () => {
    const r = { body: await prisma.inquiry.create({ data: { reference: "INQ-2026-999901", type: "CONSULTATION", status: "NEW", contactName: "Jan Jansen", contactEmail: "jan@example.test", subject: "Advies over zuurstof", message: "Welk apparaat past bij mij?", locale: "en", source: "/en/services/tailored-advice", privacyAckAt: new Date() } }) };
    const admin = await signIn("advice@crm.test.local", await adminUser("advice@crm.test.local"));
    const advice = await admin.get("/api/admin/inquiries?group=advice");
    expect(advice.body.items.map((x: { reference: string }) => x.reference)).toEqual([r.body.reference]);
    expect(advice.body.counts).toEqual({ NEW: 1 });
    const contact = await admin.get("/api/admin/inquiries");
    expect(contact.body.items.map((x: { reference: string }) => x.reference)).not.toContain(r.body.reference);
    expect(contact.body.items.length).toBeGreaterThan(0);
    expect((await admin.get(`/api/admin/inquiries/${advice.body.items[0].id}`)).body.type).toBe("CONSULTATION");
  });
});

describe("partner logos (manufacturers)", () => {
  it("serves active manufacturers with 'show logo' on, alphabetically, and protects their logos from deletion", async () => {
    const media = await prisma.media.create({ data: { storageKey: `test-logo-${Date.now()}.png`, originalName: "logo.png", mimeType: "image/png", sizeBytes: 10, checksum: "x", visibility: "PUBLIC" } });
    await prisma.manufacturer.deleteMany({ where: { name: { startsWith: "Test Mfr " } } });
    const mk = (name: string, extra: object) => ({ name, slug: name.toLowerCase().replace(/\W+/g, "-"), logoId: media.id, showLogo: true, ...extra });
    await prisma.manufacturer.createMany({ data: [
      mk("Test Mfr B", {}),
      mk("Test Mfr A", {}),
      mk("Test Mfr Hidden", { showLogo: false }),
      mk("Test Mfr Inactive", { isActive: false }),
    ] });
    const r = await request(app).get("/api/public/partner-logos");
    const names = r.body.items.map((p: { name: string }) => p.name).filter((n: string) => n.startsWith("Test Mfr "));
    expect(names).toEqual(["Test Mfr A", "Test Mfr B"]);
    const admin = await signIn("pa@crm.test.local", await adminUser("pa@crm.test.local"));
    expect((await admin.send("delete", `/api/admin/media/${media.id}`)).status).toBe(409);
    await prisma.manufacturer.deleteMany({ where: { name: { startsWith: "Test Mfr " } } });
  });
});
