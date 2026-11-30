// Phase 7a: retention policies.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/core/db.js";
import { runRetention } from "../src/modules/retention/service.js";
import { signIn, staffUser } from "./helpers.js";

const DOMAIN = "@retention-test.local";
const OLD = new Date(Date.now() - 1000 * 86_400_000);
let customerId = "";

beforeAll(async () => {
  await prisma.customer.deleteMany({ where: { email: { endsWith: DOMAIN } } }).catch(() => {});
  customerId = (await prisma.customer.create({ data: { email: `r${DOMAIN}`, name: "R" } })).id;
  await prisma.inquiry.createMany({ data: [
    { reference: `INQ-R-${Date.now()}-1`, type: "CONTACT", source: "t", status: "CLOSED", customerId, subject: "Oud", message: "Persoonlijk bericht", privacyAckAt: OLD, createdAt: OLD, updatedAt: OLD },
    { reference: `INQ-R-${Date.now()}-2`, type: "CONTACT", source: "t", status: "NEW", customerId, subject: "Open", message: "Nog open", privacyAckAt: OLD, createdAt: OLD, updatedAt: OLD },
    { reference: `INQ-R-${Date.now()}-3`, type: "CONTACT", source: "t", status: "CLOSED", customerId, subject: "Recent", message: "Recent bericht", privacyAckAt: new Date() },
    { reference: `INQ-R-${Date.now()}-4`, type: "CONTACT", source: "t", status: "SPAM", customerId, subject: "Spam", message: "Spam", privacyAckAt: OLD, createdAt: OLD },
  ] });
  await prisma.holidayRequest.create({ data: { reference: `HOL-R-${Date.now()}`, customerId, status: "COMPLETED", destinationCountry: "NL", destinationCity: "X", destinationAddress: { street: "Strand 1" }, travelFrom: OLD, travelTo: OLD, equipment: { items: [{ type: "CYLINDERS", quantity: 1 }], flowRate: "3 l/min" }, hcpConfirmed: true, notes: "COPD" } });
});
afterAll(async () => {
  await prisma.inquiry.deleteMany({ where: { customerId } });
  await prisma.holidayRequest.deleteMany({ where: { customerId } });
  await prisma.customer.deleteMany({ where: { id: customerId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.$disconnect();
});

describe("retention", () => {
  it("previews without changing anything", async () => {
    const preview = await runRetention({ dryRun: true });
    expect(preview.inquiries).toBeGreaterThanOrEqual(1);
    expect((await prisma.inquiry.findFirstOrThrow({ where: { customerId, subject: "Oud" } })).message).toBe("Persoonlijk bericht");
  });

  it("removes old personal data only, and leaves open and recent records alone", async () => {
    await runRetention({ force: true });
    const rows = await prisma.inquiry.findMany({ where: { customerId } });
    expect(rows.find((r) => r.message === "Nog open")).toBeTruthy();
    expect(rows.find((r) => r.message === "Recent bericht")).toBeTruthy();
    expect(rows.some((r) => r.message === "Persoonlijk bericht")).toBe(false);
    expect(rows.some((r) => r.status === "SPAM")).toBe(false);
    const h = await prisma.holidayRequest.findFirstOrThrow({ where: { customerId } });
    expect((h.equipment as { flowRate: string }).flowRate).toBe("");
    expect(h.notes).toBe("[removed: retention]");
    // Runs at most once a day unless forced.
    expect((await runRetention({}))["inquiries"]).toBe("already ran today");
  });

  it("can be adjusted within safe limits", async () => {
    const s = await signIn(`sa${DOMAIN}`, await staffUser(`sa${DOMAIN}`, "super_admin"));
    expect((await s.send("put", "/api/admin/retention/audit_logs", { retainDays: 30, isActive: true })).status).toBe(400); // minimum one year
    expect((await s.send("put", "/api/admin/retention/analytics_events", { retainDays: 200, isActive: true })).status).toBe(200);
    const list = await s.get("/api/admin/retention");
    expect(list.body.items.find((p: { entity: string }) => p.entity === "analytics_events").retainDays).toBe(200);
    await s.send("put", "/api/admin/retention/analytics_events", { retainDays: 395, isActive: true });
  });
});
