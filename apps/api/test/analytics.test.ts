// Phase 6d: consent, privacy-preserving analytics, reports.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { app, ORIGIN, signIn, staffUser } from "./helpers.js";

let savedFeatures: unknown;
const ev = (body: object, headers: Record<string, string> = {}) => {
  const r = request(app).post("/api/public/analytics/events").set("Origin", ORIGIN).set("User-Agent", "Mozilla/5.0 (iPhone) Safari");
  for (const [k, v] of Object.entries(headers)) r.set(k, v);
  return r.send(body);
};

beforeAll(async () => {
  await prisma.analyticsEvent.deleteMany({ where: { path: { startsWith: "/test-analytics" } } });
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
});
afterAll(async () => {
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await prisma.analyticsEvent.deleteMany({ where: { path: { startsWith: "/test-analytics" } } });
  await prisma.consentRecord.deleteMany({ where: { subjectKey: "anon:testconsent1234567890" } });
  await prisma.user.deleteMany({ where: { email: "rep@analytics-test.local" } });
  await prisma.$disconnect();
});

describe("analytics collection", () => {
  it("records nothing while analytics is off, or for bots and opt-out signals", async () => {
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), analytics: false } } });
    await ev({ type: "pageview", path: "/test-analytics/a", locale: "nl" });
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), analytics: true } } });
    await ev({ type: "pageview", path: "/test-analytics/a", locale: "nl" }, { DNT: "1" });
    await ev({ type: "pageview", path: "/test-analytics/a", locale: "nl" }, { "Sec-GPC": "1" });
    await request(app).post("/api/public/analytics/events").set("Origin", ORIGIN).set("User-Agent", "Googlebot/2.1").send({ type: "pageview", path: "/test-analytics/a" });
    expect(await prisma.analyticsEvent.count({ where: { path: { startsWith: "/test-analytics" } } })).toBe(0);
  });

  it("stores no personal data: no IP, query strings, e-mail addresses or external internal referrers", async () => {
    expect((await ev({ type: "pageview", path: "/test-analytics/a?email=x@y.nl", locale: "nl", referrer: "https://www.google.com/search?q=zuurstof" })).status).toBe(204);
    await ev({ type: "pageview", path: "/test-analytics/b", locale: "nl", referrer: "http://localhost:3100/nl" });
    await ev({ type: "search", path: "/test-analytics/b", locale: "nl", label: "contact jan@example.com" });
    const rows = await prisma.analyticsEvent.findMany({ where: { path: { startsWith: "/test-analytics" } }, orderBy: { id: "asc" } });
    expect(rows[0]!.path).toBe("/test-analytics/a");
    expect(rows[0]!.referrerHost).toBe("google.com");
    expect(rows[1]!.referrerHost).toBeNull();
    expect(rows[0]!.sessionId).toBe(rows[1]!.sessionId); // same visitor, same day
    expect(rows[0]!.device).toBe("mobile");
    const dump = JSON.stringify(rows, (_k, v) => (typeof v === "bigint" ? String(v) : v));
    expect(dump).not.toContain("example.com");
    expect(dump).not.toContain("127.0.0.1");
  });

  it("records consent choices", async () => {
    expect((await request(app).post("/api/public/analytics/consent").set("Origin", ORIGIN).send({ consentId: "testconsent1234567890", analytics: true })).status).toBe(204);
    expect(await prisma.consentRecord.count({ where: { subjectKey: "anon:testconsent1234567890", purpose: "ANALYTICS", granted: true } })).toBe(1);
  });
});

describe("reports", () => {
  it("summarise website use and operations", async () => {
    const s = await signIn("rep@analytics-test.local", await staffUser("rep@analytics-test.local", "auditor"));
    const web = await s.get("/api/admin/reports/website?days=7");
    expect(web.status).toBe(200);
    expect(web.body.series).toHaveLength(7);
    expect(web.body.pages.some((p: { path: string }) => p.path === "/test-analytics/a")).toBe(true);
    const ops = await s.get("/api/admin/reports/operations?days=90");
    expect(ops.status).toBe(200);
    expect(ops.body.monthly.length).toBeGreaterThanOrEqual(3);
    const csv = await s.get("/api/admin/reports/operations?days=90&format=csv");
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.text).toContain("month;inquiries");
  });
});
