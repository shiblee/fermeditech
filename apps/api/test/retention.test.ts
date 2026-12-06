// Phase 7a: retention policies.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/core/db.js";
import { runRetention } from "../src/modules/retention/service.js";
import { signIn, adminUser } from "./helpers.js";

const DOMAIN = "@retention-test.local";
const OLD = new Date(Date.now() - 1000 * 86_400_000);
const TAG = `R${Date.now()}`;
const mine = { reference: { contains: TAG } };
const contact = { contactName: "R", contactEmail: `r${DOMAIN}` };

beforeAll(async () => {
  await prisma.inquiry.createMany({ data: [
    { reference: `INQ-${TAG}-1`, type: "CONTACT", source: "t", status: "CLOSED", ...contact, subject: "Oud", message: "Persoonlijk bericht", privacyAckAt: OLD, createdAt: OLD, updatedAt: OLD },
    { reference: `INQ-${TAG}-2`, type: "CONTACT", source: "t", status: "NEW", ...contact, subject: "Open", message: "Nog open", privacyAckAt: OLD, createdAt: OLD, updatedAt: OLD },
    { reference: `INQ-${TAG}-3`, type: "CONTACT", source: "t", status: "CLOSED", ...contact, subject: "Recent", message: "Recent bericht", privacyAckAt: new Date() },
    { reference: `INQ-${TAG}-4`, type: "CONTACT", source: "t", status: "SPAM", ...contact, subject: "Spam", message: "Spam", privacyAckAt: OLD, createdAt: OLD },
  ] });
  await prisma.holidayRequest.create({ data: { reference: `HOL-${TAG}`, ...contact, status: "COMPLETED", destinationCountry: "NL", destinationCity: "X", destinationAddress: { street: "Strand 1" }, travelFrom: OLD, travelTo: OLD, equipment: { items: [{ type: "CYLINDERS", quantity: 1 }], flowRate: "3 l/min" }, hcpConfirmed: true, notes: "COPD" } });
});
afterAll(async () => {
  await prisma.inquiry.deleteMany({ where: mine });
  await prisma.holidayRequest.deleteMany({ where: mine });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.$disconnect();
});

describe("retention", () => {
  it("previews without changing anything", async () => {
    const preview = await runRetention({ dryRun: true });
    expect(preview.inquiries).toBeGreaterThanOrEqual(1);
    expect((await prisma.inquiry.findFirstOrThrow({ where: { ...mine, subject: "Oud" } })).message).toBe("Persoonlijk bericht");
  });

  it("removes old personal data only, and leaves open and recent records alone", async () => {
    await runRetention({ force: true });
    const rows = await prisma.inquiry.findMany({ where: mine });
    expect(rows.find((r) => r.message === "Nog open")).toBeTruthy();
    expect(rows.find((r) => r.message === "Recent bericht")).toBeTruthy();
    expect(rows.some((r) => r.message === "Persoonlijk bericht")).toBe(false);
    expect(rows.find((r) => r.subject === "[removed]")).toMatchObject({ contactName: "[removed]", contactEmail: "removed@removed.invalid", contactPhone: null });
    expect(rows.some((r) => r.status === "SPAM")).toBe(false);
    const h = await prisma.holidayRequest.findFirstOrThrow({ where: mine });
    expect((h.equipment as { flowRate: string }).flowRate).toBe("");
    expect(h.notes).toBe("[removed: retention]");
    // Runs at most once a day unless forced.
    expect((await runRetention({}))["inquiries"]).toBe("already ran today");
  });

  it("can be adjusted within safe limits", async () => {
    const s = await signIn(`sa${DOMAIN}`, await adminUser(`sa${DOMAIN}`));
    expect((await s.send("put", "/api/admin/retention/audit_logs", { retainDays: 30, isActive: true })).status).toBe(400); // minimum one year
    expect((await s.send("put", "/api/admin/retention/email_logs", { retainDays: 200, isActive: true })).status).toBe(200);
    const list = await s.get("/api/admin/retention");
    expect(list.body.items.find((p: { entity: string }) => p.entity === "email_logs").retainDays).toBe(200);
    await s.send("put", "/api/admin/retention/email_logs", { retainDays: 365, isActive: true });
  });
});
