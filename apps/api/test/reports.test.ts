// Dashboard report: month-by-month requests for the four services.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/core/db.js";
import { signIn, adminUser } from "./helpers.js";

const DOMAIN = "@reports-test.local";
let admin: Awaited<ReturnType<typeof signIn>>;
const TAG = `RPT${Date.now()}`;

beforeAll(async () => {
  admin = await signIn(`r${DOMAIN}`, await adminUser(`r${DOMAIN}`));
  const contact = { contactName: "Report Test", contactEmail: `x${DOMAIN}` };
  await prisma.serviceRequest.createMany({ data: [
    { reference: `SRV-${TAG}-1`, type: "REPAIR", status: "SUBMITTED", issueDescription: "x", ...contact },
    { reference: `SRV-${TAG}-2`, type: "MAINTENANCE", status: "SUBMITTED", issueDescription: "x", ...contact },
    { reference: `BRK-${TAG}-1`, type: "BREAKDOWN", status: "SUBMITTED", issueDescription: "x", ...contact },
  ] });
  await prisma.inquiry.createMany({ data: [
    { reference: `INQ-${TAG}-1`, type: "CONSULTATION", source: "t", status: "NEW", subject: "a", message: "m", privacyAckAt: new Date(), ...contact },
    { reference: `INQ-${TAG}-2`, type: "CONSULTATION", source: "t", status: "SPAM", subject: "a", message: "m", privacyAckAt: new Date(), ...contact },
  ] });
});
afterAll(async () => {
  await prisma.serviceRequest.deleteMany({ where: { reference: { contains: TAG } } });
  await prisma.inquiry.deleteMany({ where: { reference: { contains: TAG } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.$disconnect();
});

describe("reports", () => {
  it("counts the four services per month for 3, 6 or 12 months, without spam", async () => {
    const before = (await admin.get("/api/admin/reports/monthly?months=3")).body;
    expect(before.items).toHaveLength(3);
    const now = before.items.at(-1);
    expect(now.month).toBe(new Date().toISOString().slice(0, 7));
    expect(now.service).toBeGreaterThanOrEqual(2);
    expect(now.breakdowns).toBeGreaterThanOrEqual(1);
    expect(now.advice).toBeGreaterThanOrEqual(1);
    const spamFree = await prisma.inquiry.count({ where: { type: "CONSULTATION", status: { not: "SPAM" }, createdAt: { gte: new Date(new Date().toISOString().slice(0, 7) + "-01T00:00:00Z") } } });
    expect(now.advice).toBe(spamFree);
    expect((await admin.get("/api/admin/reports/monthly?months=12")).body.items).toHaveLength(12);
    expect((await admin.get("/api/admin/reports/monthly?months=6")).body.items).toHaveLength(6);
    expect((await admin.get("/api/admin/reports/monthly?months=5")).status).toBe(400);
  });
});
