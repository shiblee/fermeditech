// Manufacturer module: welcome e-mail, unit assignment and return, activity e-mails, manufacturer accounts
// and portal isolation (reference + city only), risk flags and the AI helpers (with a stub responder).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { prisma } from "../src/core/db.js";
import { issueToken } from "../src/modules/portal/accounts.js";
import { riskFlags, sendPendingEventEmails, sendWeeklyDigests } from "../src/modules/units/service.js";
import { setAiResponder } from "../src/modules/ai/client.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@units-test.local";
const SERIAL = "UNT-TEST";
const MFR = ["Units Test Medical", "Units Other Medical"];
let mgr: Awaited<ReturnType<typeof signIn>>;
let catalogue: Awaited<ReturnType<typeof signIn>>;
let mfrId = "", otherMfrId = "", productId = "", unitId = "", unit2Id = "", otherUnitId = "", customerId = "";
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
  await prisma.customer.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.manufacturer.deleteMany({ where: { name: { in: MFR } } });
  await prisma.emailLog.deleteMany({ where: { recipient: { endsWith: DOMAIN } } });
}

const mails = (recipient: string, templateKey: string) => prisma.emailLog.findMany({ where: { recipient, templateKey }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  await cleanup();
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
  const category = await prisma.category.findFirstOrThrow();
  const m = await prisma.manufacturer.create({ data: { name: MFR[0]!, slug: "units-test-medical", notificationEmail: `service${DOMAIN}`, notifyLocale: "en" } });
  const o = await prisma.manufacturer.create({ data: { name: MFR[1]!, slug: "units-other-medical", notificationEmail: `other${DOMAIN}` } });
  mfrId = m.id; otherMfrId = o.id;
  const p = await prisma.product.create({ data: { manufacturerId: m.id, categoryId: category.id, modelNumber: "UT-5", translations: { create: [{ locale: "en", name: "UnitTest Concentrator 5", slug: "unittest-concentrator-5" }] } } });
  const p2 = await prisma.product.create({ data: { manufacturerId: o.id, categoryId: category.id, translations: { create: [{ locale: "en", name: "Other Concentrator", slug: "unittest-other-concentrator" }] } } });
  productId = p.id;
  mgr = await signIn(`inv${DOMAIN}`, await staffUser(`inv${DOMAIN}`, "inventory_manager"));
  catalogue = await signIn(`cat${DOMAIN}`, await staffUser(`cat${DOMAIN}`, "product_manager"));
  const mk = async (pid: string, serial: string) => {
    const r = await mgr.send("post", "/api/admin/inventory/units", { productId: pid, serialNumber: serial, purpose: "LOAN" });
    expect(r.status).toBe(201);
    return r.body.id as string;
  };
  unitId = await mk(productId, `${SERIAL}-001`);
  unit2Id = await mk(productId, `${SERIAL}-002`);
  otherUnitId = await mk(p2.id, `${SERIAL}-900`);
  const c = await prisma.customer.create({ data: { name: "Henk de Vries", email: `henk${DOMAIN}`, phone: "0612345678", street: "Dorpsstraat 1", postalCode: "1300 AA", city: "Almere" } });
  customerId = c.id;
});

afterAll(async () => {
  setAiResponder(null);
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await cleanup();
});

describe("welcome e-mail", () => {
  it("is sent once, right after the e-mail address is confirmed", async () => {
    const email = `new-customer${DOMAIN}`;
    const user = await prisma.user.create({ data: { email, type: "CUSTOMER", firstName: "Nina", lastName: "Nieuw", passwordHash: await argon2.hash(PASSWORD) } });
    const token = await issueToken(prisma, user.id, "EMAIL_VERIFY");
    expect((await request(app).post("/api/auth/verify-email").set("Origin", ORIGIN).send({ token })).status).toBe(200);
    const welcome = await mails(email, "auth.welcome");
    expect(welcome).toHaveLength(1);
    expect((welcome[0]!.payload as Record<string, string>).firstName).toBe("Nina");
    // A second confirmation link (resend) cannot send a second welcome.
    const again = await issueToken(prisma, user.id, "EMAIL_VERIFY");
    await request(app).post("/api/auth/verify-email").set("Origin", ORIGIN).send({ token: again });
    expect(await mails(email, "auth.welcome")).toHaveLength(1);
  });
});

describe("assign and return", () => {
  it("records the stock receipt as an event and e-mails the manufacturer", async () => {
    await sendPendingEventEmails();
    const received = await mails(`service${DOMAIN}`, "manufacturer.activity");
    expect(received.length).toBeGreaterThanOrEqual(2);
    expect((received[0]!.payload as Record<string, string>).headline).toMatch(/added to stock/);
    // The other manufacturer only hears about its own unit.
    expect((await mails(`other${DOMAIN}`, "manufacturer.activity")).length).toBe(1);
  });

  it("assigns a unit to one customer at a time", async () => {
    const r = await mgr.send("post", `/api/admin/assignments/units/${unitId}/assign`, { customerId, expectedReturnAt: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10), notes: "Delivered by van" });
    expect(r.status).toBe(201);
    expect(r.body.reference).toMatch(/^ASG-\d{4}-\d{6}$/);
    const unit = await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } });
    expect(unit.condition).toBe("ASSIGNED");
    const again = await mgr.send("post", `/api/admin/assignments/units/${unitId}/assign`, { customerId });
    expect(again.status).toBe(409);
    // Manual status changes are refused while the unit is with a customer.
    expect((await mgr.send("put", `/api/admin/inventory/units/${unitId}`, { condition: "AVAILABLE", warehouseId: null })).status).toBe(400);
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    expect(customer.reference).toMatch(/^CUS-\d{4}-\d{6}$/);
  });

  it("e-mails the assignment to the manufacturer with reference and city only", async () => {
    await sendPendingEventEmails();
    const all = await mails(`service${DOMAIN}`, "manufacturer.activity");
    const assigned = all.find((m) => /Assigned to customer/.test((m.payload as Record<string, string>).headline ?? ""));
    expect(assigned).toBeTruthy();
    const text = JSON.stringify(assigned!.payload);
    expect(text).toMatch(/CUS-\d{4}-\d{6}/);
    expect(text).toContain("Almere");
    for (const secret of ["Henk", "Vries", "Dorpsstraat", "0612345678", "henk@", "Delivered by van"]) expect(text).not.toContain(secret);
  });

  it("refuses units that are not available", async () => {
    await mgr.send("put", `/api/admin/inventory/units/${unit2Id}`, { condition: "IN_MAINTENANCE", warehouseId: null });
    const r = await mgr.send("post", `/api/admin/assignments/units/${unit2Id}/assign`, { customerId });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("UNIT_NOT_AVAILABLE");
  });

  it("returns the unit with its condition and tells the manufacturer", async () => {
    const r = await mgr.send("post", `/api/admin/assignments/units/${unitId}/return`, { condition: "IN_MAINTENANCE", notes: "Filter dirty" });
    expect(r.status).toBe(200);
    const unit = await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } });
    expect(unit.condition).toBe("IN_MAINTENANCE");
    expect((await mgr.send("post", `/api/admin/assignments/units/${unitId}/return`, { condition: "AVAILABLE" })).status).toBe(409);
    await sendPendingEventEmails();
    const returned = (await mails(`service${DOMAIN}`, "manufacturer.activity")).find((m) => /Returned by customer/.test((m.payload as Record<string, string>).headline ?? ""));
    expect(returned).toBeTruthy();
    expect(JSON.stringify(returned!.payload)).not.toContain("Filter dirty");
    expect(await prisma.unitEvent.count({ where: { unitId, notifiedAt: null } })).toBe(0);
  });

  it("shows staff the complete history", async () => {
    const r = await mgr.get(`/api/admin/assignments/units/${unitId}`);
    expect(r.status).toBe(200);
    expect(r.body.assignments).toHaveLength(1);
    expect(r.body.assignments[0].customer.name).toBe("Henk de Vries");
    expect(r.body.events.map((e: { type: string }) => e.type)).toEqual(expect.arrayContaining(["RECEIVED", "ASSIGNED", "RETURNED"]));
    const p = await mgr.get(`/api/admin/assignments/products/${productId}`);
    expect(p.status).toBe(200);
    expect(p.body.units).toHaveLength(2);
  });
});

describe("manufacturer accounts and portal", () => {
  const email = `rep${DOMAIN}`;
  let portal: ReturnType<typeof request.agent>;
  let csrf = "";

  it("only staff with manufacturers.manage can invite; the invite sets the password", async () => {
    expect((await mgr.send("post", `/api/admin/manufacturers/${mfrId}/accounts`, { email, firstName: "Rita" })).status).toBe(403);
    const r = await catalogue.send("post", `/api/admin/manufacturers/${mfrId}/accounts`, { email, firstName: "Rita", lastName: "Rep" });
    expect(r.status).toBe(201);
    const invite = (await mails(email, "auth.account_invite"))[0]!;
    const url = new URL((invite.payload as Record<string, string>).actionUrl!);
    expect(url.pathname).toBe("/manufacturer/accept-invite");
    // Not usable before the invitation is accepted.
    expect((await request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD })).status).toBe(401);
    const a = await request(app).post("/api/auth/account-invite/accept").set("Origin", ORIGIN).send({ token: url.searchParams.get("token"), password: PASSWORD });
    expect(a.status).toBe(200);
    portal = request.agent(app);
    const login = await portal.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD });
    expect(login.status).toBe(200);
    csrf = login.body.csrf;
  });

  it("sees only its own units, with customers as reference and city", async () => {
    const units = await portal.get("/api/manufacturer/units");
    expect(units.status).toBe(200);
    expect(units.body.items.map((u: { serialNumber: string }) => u.serialNumber).sort()).toEqual([`${SERIAL}-001`, `${SERIAL}-002`]);
    const h = await portal.get(`/api/manufacturer/units/${unitId}`);
    expect(h.status).toBe(200);
    const text = JSON.stringify(h.body);
    expect(text).toMatch(/CUS-\d{4}-\d{6}/);
    for (const secret of ["Henk", "Dorpsstraat", "0612345678", "Delivered by van", "Filter dirty"]) expect(text).not.toContain(secret);
    expect((await portal.get(`/api/manufacturer/units/${otherUnitId}`)).status).toBe(404);
    expect((await portal.get("/api/manufacturer/overview")).body.counts.units).toBe(2);
  });

  it("is kept out of the admin panel and the customer portal", async () => {
    expect((await portal.get("/api/admin/assignments/overview")).status).toBe(403);
    expect((await portal.get("/api/portal/devices")).status).toBe(403);
    expect((await mgr.get("/api/manufacturer/overview")).status).toBe(403);
  });

  it("receives activity e-mails once the account is active", async () => {
    await mgr.send("post", `/api/admin/assignments/units/${unitId}/notes`, { text: "Firmware updated to 2.4" });
    await sendPendingEventEmails();
    const notes = (await mails(email, "manufacturer.activity")).filter((m) => /Note from Fermeditech/.test((m.payload as Record<string, string>).headline ?? ""));
    expect(notes).toHaveLength(1);
  });

  it("deactivated accounts are signed out", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect((await catalogue.send("put", `/api/admin/manufacturers/${mfrId}/accounts/${user.id}`, { isActive: false })).status).toBe(200);
    expect((await portal.get("/api/manufacturer/overview")).status).toBe(401);
    void csrf;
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
      return { insight: "First return of this unit." };
    });
  });

  it("is refused when the feature is off", async () => {
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), aiAssistance: false } } });
    expect((await mgr.send("post", "/api/admin/assignments/insights", { unitId })).status).toBe(403);
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), aiAssistance: true } } });
  });

  it("summarises history and answers questions without customer identities", async () => {
    const s = await mgr.send("post", "/api/admin/assignments/insights", { unitId });
    expect(s.status).toBe(200);
    expect(s.body.recommendations).toEqual(["Check the filter"]);
    const a = await mgr.send("post", "/api/admin/assignments/ask", { question: "Which units are in maintenance?", productId });
    expect(a.status).toBe(200);
    expect(a.body.answer).toMatch(/maintenance/);
    for (const p of prompts) for (const secret of ["Henk", "Dorpsstraat", "0612345678", "henk@"]) expect(p).not.toContain(secret);
    expect(prompts.some((p) => p.includes(`${SERIAL}-001`))).toBe(true);
  });

  it("adds an insight to activity e-mails", async () => {
    await mgr.send("put", `/api/admin/inventory/units/${unitId}`, { condition: "AVAILABLE", warehouseId: null, reference: "Filter replaced" });
    await sendPendingEventEmails();
    const last = (await mails(`service${DOMAIN}`, "manufacturer.activity")).at(-1)!;
    expect((last.payload as Record<string, string>).insight).toContain("First return of this unit.");
  });

  it("sends the weekly digest once per week", async () => {
    await prisma.manufacturer.update({ where: { id: otherMfrId }, data: { weeklyDigest: false } });
    expect(await sendWeeklyDigests()).toBeGreaterThanOrEqual(1);
    const digest = await mails(`service${DOMAIN}`, "manufacturer.digest");
    expect(digest).toHaveLength(1);
    expect((digest[0]!.payload as Record<string, string>).insight).toContain("First return");
    await sendWeeklyDigests();
    expect(await mails(`service${DOMAIN}`, "manufacturer.digest")).toHaveLength(1);
    expect(await mails(`other${DOMAIN}`, "manufacturer.digest")).toHaveLength(0);
  });
});
