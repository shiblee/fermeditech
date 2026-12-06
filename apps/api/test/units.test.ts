// Unit assignments (admin only): unit assignment and return, history, risk flags and the AI
// helpers (with a stub responder). Manufacturers do not see unit assignments and get no e-mail about them
// (their sign-in area, D50, is tested in manufacturer-accounts.test.ts).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { riskFlags } from "../src/modules/units/service.js";
import { setAiResponder } from "../src/modules/ai/client.js";
import { app, ORIGIN, PASSWORD, signIn, adminUser } from "./helpers.js";

const DOMAIN = "@units-test.local";
const SERIAL = "UNT-TEST";
const MFR = ["Units Test Medical", "Units Other Medical"];
let mgr: Awaited<ReturnType<typeof signIn>>;
let productId = "", unitId = "", unit2Id = "";
const contact = { name: "Henk de Vries", email: `henk${DOMAIN}`, phone: "0612345678", street: "Dorpsstraat 1", postalCode: "1300 AA", city: "Almere" };
let savedFeatures: unknown;

async function cleanup() {
  const units = await prisma.inventoryUnit.findMany({ where: { serialNumber: { startsWith: SERIAL } }, select: { id: true } });
  const ids = units.map((u) => u.id);
  await prisma.unitEvent.deleteMany({ where: { unitId: { in: ids } } });
  await prisma.unitAssignment.deleteMany({ where: { unitId: { in: ids } } });
  await prisma.stockMovement.deleteMany({ where: { unitId: { in: ids } } });
  await prisma.inventoryUnit.deleteMany({ where: { id: { in: ids } } });
  await prisma.product.deleteMany({ where: { manufacturer: { name: { in: MFR } } } });
  await prisma.session.deleteMany({ where: { user: { email: { endsWith: DOMAIN } } } });
  const users = await prisma.user.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  await prisma.authToken.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.manufacturer.deleteMany({ where: { name: { in: MFR } } });
  await prisma.emailLog.deleteMany({ where: { recipient: { endsWith: DOMAIN } } });
}


beforeAll(async () => {
  await cleanup();
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
  const category = await prisma.category.findFirstOrThrow();
  const m = await prisma.manufacturer.create({ data: { name: MFR[0]!, slug: "units-test-medical" } });
  const o = await prisma.manufacturer.create({ data: { name: MFR[1]!, slug: "units-other-medical" } });
  const p = await prisma.product.create({ data: { manufacturerId: m.id, categoryId: category.id, modelNumber: "UT-5", translations: { create: [{ locale: "en", name: "UnitTest Concentrator 5", slug: "unittest-concentrator-5" }] } } });
  const p2 = await prisma.product.create({ data: { manufacturerId: o.id, categoryId: category.id, translations: { create: [{ locale: "en", name: "Other Concentrator", slug: "unittest-other-concentrator" }] } } });
  productId = p.id;
  mgr = await signIn(`inv${DOMAIN}`, await adminUser(`inv${DOMAIN}`));
  const mk = async (pid: string, serial: string) => {
    const r = await mgr.send("post", "/api/admin/inventory/units", { productId: pid, serialNumber: serial, purpose: "LOAN" });
    expect(r.status).toBe(201);
    return r.body.id as string;
  };
  unitId = await mk(productId, `${SERIAL}-001`);
  unit2Id = await mk(productId, `${SERIAL}-002`);
  await mk(p2.id, `${SERIAL}-900`);
});

afterAll(async () => {
  setAiResponder(null);
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await cleanup();
});

describe("assign and return", () => {
  it("records the stock receipt as an event, without e-mailing anyone", async () => {
    expect(await prisma.unitEvent.count({ where: { unitId, type: "RECEIVED" } })).toBe(1);
    expect(await prisma.emailLog.count({ where: { templateKey: { startsWith: "manufacturer." } } })).toBe(0);
  });

  it("assigns a unit to one person at a time", async () => {
    const r = await mgr.send("post", `/api/admin/assignments/units/${unitId}/assign`, { contact, expectedReturnAt: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10), notes: "Delivered by van" });
    expect(r.status).toBe(201);
    expect(r.body.reference).toMatch(/^ASG-\d{4}-\d{6}$/);
    const unit = await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } });
    expect(unit.condition).toBe("ASSIGNED");
    const again = await mgr.send("post", `/api/admin/assignments/units/${unitId}/assign`, { contact });
    expect(again.status).toBe(409);
    // Manual status changes are refused while the unit is assigned.
    expect((await mgr.send("put", `/api/admin/inventory/units/${unitId}`, { condition: "AVAILABLE" })).status).toBe(400);
    const assignment = await prisma.unitAssignment.findFirstOrThrow({ where: { unitId } });
    expect(assignment).toMatchObject({ contactName: "Henk de Vries", contactEmail: `henk${DOMAIN}`, contactPhone: "0612345678", contactStreet: "Dorpsstraat 1", contactPostalCode: "1300 AA", contactCity: "Almere" });
  });

  it("refuses units that are not available", async () => {
    await mgr.send("put", `/api/admin/inventory/units/${unit2Id}`, { condition: "IN_MAINTENANCE" });
    const r = await mgr.send("post", `/api/admin/assignments/units/${unit2Id}/assign`, { contact });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("UNIT_NOT_AVAILABLE");
  });

  it("returns the unit with its condition", async () => {
    const r = await mgr.send("post", `/api/admin/assignments/units/${unitId}/return`, { condition: "IN_MAINTENANCE", notes: "Filter dirty" });
    expect(r.status).toBe(200);
    const unit = await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } });
    expect(unit.condition).toBe("IN_MAINTENANCE");
    expect((await mgr.send("post", `/api/admin/assignments/units/${unitId}/return`, { condition: "AVAILABLE" })).status).toBe(409);
    expect(await prisma.unitEvent.count({ where: { unitId, type: "RETURNED" } })).toBe(1);
  });

  it("takes an optional start date and return date, and refuses a return date before the start", async () => {
    const u = await mgr.send("post", "/api/admin/inventory/units", { productId, serialNumber: `${SERIAL}-010` });
    expect(u.status).toBe(201);
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const bad = await mgr.send("post", `/api/admin/assignments/units/${u.body.id}/assign`, { contact, startDate: day(-3), expectedReturnAt: day(-5) });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details[0].path).toBe("expectedReturnAt");
    const ok = await mgr.send("post", `/api/admin/assignments/units/${u.body.id}/assign`, { contact, startDate: day(-3), expectedReturnAt: day(-1) });
    expect(ok.status).toBe(201);
    const a = await prisma.unitAssignment.findFirstOrThrow({ where: { unitId: u.body.id } });
    expect(a.assignedAt.toISOString().slice(0, 10)).toBe(day(-3));
    const h = await mgr.get(`/api/admin/assignments/units/${u.body.id}`);
    expect(h.body.current).toMatchObject({ days: 3, overdue: true }); // back-dated, already past its return date
    expect(h.body.events.find((e: { type: string }) => e.type === "ASSIGNED").details.join(" ")).toContain("Start date");
    // No dates at all: starts today, open-ended.
    const u2 = await mgr.send("post", "/api/admin/inventory/units", { productId, serialNumber: `${SERIAL}-011` });
    expect((await mgr.send("post", `/api/admin/assignments/units/${u2.body.id}/assign`, { contact })).status).toBe(201);
    const a2 = await prisma.unitAssignment.findFirstOrThrow({ where: { unitId: u2.body.id } });
    expect(a2.assignedAt.toISOString().slice(0, 10)).toBe(day(0));
    expect(a2.expectedReturnAt).toBeNull();
  });

  it("shows admins the complete history", async () => {
    const r = await mgr.get(`/api/admin/assignments/units/${unitId}`);
    expect(r.status).toBe(200);
    expect(r.body.assignments).toHaveLength(1);
    expect(r.body.assignments[0].contact).toMatchObject({ name: "Henk de Vries", city: "Almere" });
    expect(r.body.events.map((e: { type: string }) => e.type)).toEqual(expect.arrayContaining(["RECEIVED", "ASSIGNED", "RETURNED"]));
    const p = await mgr.get(`/api/admin/assignments/products/${productId}`);
    expect(p.status).toBe(200);
    expect(p.body.units).toHaveLength(4); // two from the date test above
  });
});

describe("old manufacturer portal endpoints", () => {
  it("are gone: no unit overview, account list, notifications or invitations", async () => {
    const m = await prisma.manufacturer.findFirstOrThrow({ where: { name: MFR[0]! } });
    expect((await mgr.get(`/api/admin/manufacturers/${m.id}/accounts`)).status).toBe(404);
    expect((await mgr.send("put", `/api/admin/manufacturers/${m.id}/notifications`, { notifyLocale: "en", weeklyDigest: true })).status).toBe(404);
    expect((await request(app).post("/api/auth/account-invite/accept").set("Origin", ORIGIN).send({ token: "x".repeat(30), password: PASSWORD })).status).toBe(404);
  });
});

describe("risk flags", () => {
  const d = (days: number) => new Date(Date.now() - days * 86_400_000);
  it("flags early returns, damage and overdue units", () => {
    const flags = riskFlags({ condition: "ASSIGNED", lastEventAt: d(1) }, [
      { assignedAt: d(10), returnedAt: null, expectedReturnAt: d(5), returnCondition: null },
      { assignedAt: d(40), returnedAt: d(35), expectedReturnAt: null, returnCondition: "DAMAGED" },
      { assignedAt: d(80), returnedAt: d(75), expectedReturnAt: null, returnCondition: "IN_MAINTENANCE" },
      { assignedAt: d(120), returnedAt: d(100), expectedReturnAt: null, returnCondition: "AVAILABLE" },
    ]);
    expect(flags.map((f) => f.code).sort()).toEqual(["DAMAGE_HISTORY", "OVERDUE", "REPEATED_RETURNS", "SHORT_ASSIGNMENTS"]);
  });
  it("says nothing about a healthy unit", () => {
    expect(riskFlags({ condition: "ASSIGNED", lastEventAt: d(1) }, [{ assignedAt: d(200), returnedAt: d(100), expectedReturnAt: null, returnCondition: "AVAILABLE" }])).toEqual([]);
  });
});

describe("AI", () => {
  const prompts: string[] = [];
  beforeAll(async () => {
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), aiAssistance: true } } });
    setAiResponder(async (task, prompt) => {
      prompts.push(prompt);
      if (task === "summary") return { summary: "Unit went out once and came back for maintenance.", highlights: ["1 assignment"], risks: [], recommendations: ["Check the filter"] };
      if (task === "ask") return { answer: "One unit is in maintenance.", basedOn: [`${SERIAL}-001`] };
      return {};
    });
  });

  it("is refused when the feature is off", async () => {
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), aiAssistance: false } } });
    expect((await mgr.send("post", "/api/admin/assignments/insights", { unitId })).status).toBe(403);
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), aiAssistance: true } } });
  });

  // Uses a fake AI inside the Node.js process: not applicable to a separate server (contract run).
  it.skipIf(Boolean(process.env.API_TARGET_URL))("summarises history and answers questions without personal details", async () => {
    const s = await mgr.send("post", "/api/admin/assignments/insights", { unitId });
    expect(s.status).toBe(200);
    expect(s.body.recommendations).toEqual(["Check the filter"]);
    const a = await mgr.send("post", "/api/admin/assignments/ask", { question: "Which units are in maintenance?", productId });
    expect(a.status).toBe(200);
    expect(a.body.answer).toMatch(/maintenance/);
    for (const p of prompts) for (const secret of ["Henk", "Dorpsstraat", "0612345678", "henk@"]) expect(p).not.toContain(secret);
    expect(prompts.some((p) => p.includes(`${SERIAL}-001`))).toBe(true);
  });
});
