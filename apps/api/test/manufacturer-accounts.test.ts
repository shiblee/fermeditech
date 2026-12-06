// Manufacturers are our partners (D50): the admin sets a logo and a sign-in e-mail and password per manufacturer;
// manufacturers sign in on their own page, reach only the manufacturer area API, and can change their password.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { memoryOutbox, processEmailQueue } from "../src/core/mail.js";
import { app, ORIGIN, PASSWORD, signIn, adminUser, solveCaptcha } from "./helpers.js";

const DOMAIN = "@mfr-account-test.local";
const MFR_PW = "Maker-pass-2026!";
let admin: Awaited<ReturnType<typeof signIn>>;
let logoId = "";
let mfrId = "";

async function cleanup() {
  const units = { unit: { product: { manufacturer: { name: { startsWith: "Test Maker" } } } } };
  await prisma.unitEvent.deleteMany({ where: units });
  await prisma.unitAssignment.deleteMany({ where: units });
  await prisma.stockMovement.deleteMany({ where: units });
  await prisma.inventoryUnit.deleteMany({ where: { product: { manufacturer: { name: { startsWith: "Test Maker" } } } } });
  await prisma.product.deleteMany({ where: { manufacturer: { name: { startsWith: "Test Maker" } } } });
  await prisma.manufacturer.deleteMany({ where: { name: { startsWith: "Test Maker" } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.media.deleteMany({ where: { storageKey: { startsWith: "test-maker-logo-" } } });
}

/** Signs in on the given sign-in page; returns the agent and the response. */
async function login(email: string, password: string, area?: "admin" | "manufacturer") {
  const agent = request.agent(app);
  const r = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password, captcha: await solveCaptcha(agent), ...(area ? { area } : {}) });
  return { agent, r, send: (url: string, body: object) => agent.post(url).set("Origin", ORIGIN).set("x-csrf-token", r.body.csrf).send(body) };
}
const base = () => ({ name: "Test Maker A", isActive: true, logoId, showLogo: true });

beforeAll(async () => {
  await cleanup();
  admin = await signIn(`admin${DOMAIN}`, await adminUser(`admin${DOMAIN}`));
  logoId = (await prisma.media.create({ data: { storageKey: `test-maker-logo-${Date.now()}.png`, originalName: "logo.png", mimeType: "image/png", sizeBytes: 10, checksum: "x", visibility: "PUBLIC" } })).id;
});
afterAll(async () => { await cleanup(); await prisma.$disconnect(); });

describe("admin: manufacturer logo and sign-in", () => {
  it("needs a logo to show it, a strong password and an unused e-mail for a new account", async () => {
    const noLogo = await admin.send("post", "/api/admin/manufacturers", { ...base(), logoId: null });
    expect(noLogo.body.error.details[0].path).toBe("logoId");
    expect((await admin.send("post", "/api/admin/manufacturers", { ...base(), loginEmail: `a${DOMAIN}` })).body.error.details[0].path).toBe("password");
    expect((await admin.send("post", "/api/admin/manufacturers", { ...base(), loginEmail: `a${DOMAIN}`, password: "weak" })).status).toBe(400);
    const taken = await admin.send("post", "/api/admin/manufacturers", { ...base(), loginEmail: `admin${DOMAIN}`, password: MFR_PW });
    expect(taken.status).toBe(409);
    expect(taken.body.error.details[0].path).toBe("loginEmail");
    expect(await prisma.manufacturer.count({ where: { name: "Test Maker A" } })).toBe(0); // nothing half-saved

    const r = await admin.send("post", "/api/admin/manufacturers", { ...base(), loginEmail: `A${DOMAIN}`, password: MFR_PW });
    expect(r.status).toBe(201);
    mfrId = r.body.id;
    expect(await prisma.user.findUniqueOrThrow({ where: { manufacturerId: mfrId } })).toMatchObject({ email: `a${DOMAIN}`, type: "MANUFACTURER", name: "Test Maker A", isActive: true });
    const row = (await admin.get("/api/admin/manufacturers")).body.items.find((m: { id: string }) => m.id === mfrId);
    expect(row).toMatchObject({ showLogo: true, account: { email: `a${DOMAIN}`, canSignIn: true } });
    const strip = await request(app).get("/api/public/partner-logos");
    expect(strip.body.items.find((m: { id: string }) => m.id === mfrId)).toMatchObject({ name: "Test Maker A" });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "manufacturer.create", entityId: mfrId } });
    expect(JSON.stringify(audit.changes)).not.toContain(MFR_PW);
  });

  it("keeps the password when it is left empty", async () => {
    const before = (await prisma.user.findUniqueOrThrow({ where: { manufacturerId: mfrId } })).passwordHash;
    expect((await admin.send("put", `/api/admin/manufacturers/${mfrId}`, { ...base(), name: "Test Maker A1", loginEmail: `a${DOMAIN}`, password: "" })).status).toBe(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { manufacturerId: mfrId } });
    expect(user.passwordHash).toBe(before);
    expect(user.name).toBe("Test Maker A1");
  });
});

describe("manufacturer sign-in", () => {
  it("signs in on the manufacturer page only, and is refused by the admin panel", async () => {
    expect((await login(`a${DOMAIN}`, MFR_PW)).r.status).toBe(401); // the admin sign-in page refuses manufacturers
    expect((await login(`admin${DOMAIN}`, PASSWORD, "manufacturer")).r.status).toBe(401); // and the manufacturer page refuses admins
    const m = await login(`a${DOMAIN}`, MFR_PW, "manufacturer");
    expect(m.r.status).toBe(200);
    expect(m.r.body.mfa).toBe("NOT_REQUIRED");
    const me = await m.agent.get("/api/manufacturer/me");
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ manufacturer: { id: mfrId, name: "Test Maker A1", productCount: 0 }, email: `a${DOMAIN}` });
    for (const url of ["/api/admin/manufacturers", "/api/admin/dashboard", "/api/admin/products"]) expect((await m.agent.get(url)).status).toBe(403);
    expect((await m.send("/api/auth/email/change", { newEmail: `x${DOMAIN}`, password: MFR_PW })).status).toBe(403); // the admin manages the address
    expect((await admin.get("/api/manufacturer/me")).status).toBe(403); // admins are not manufacturers
    expect((await request(app).get("/api/manufacturer/me")).status).toBe(401);
  });

  it("lets the manufacturer change their own password", async () => {
    const m = await login(`a${DOMAIN}`, MFR_PW, "manufacturer");
    expect((await m.send("/api/auth/password", { currentPassword: "wrong", newPassword: "Another-pass-2026!" })).status).toBe(401);
    expect((await m.send("/api/auth/password", { currentPassword: MFR_PW, newPassword: "Another-pass-2026!" })).status).toBe(200);
    expect((await login(`a${DOMAIN}`, "Another-pass-2026!", "manufacturer")).r.status).toBe(200);
  });

  it("resets a forgotten password with a 6-digit e-mail code, then a new-password step", async () => {
    const post = (url: string, body: object) => request(app).post(url).set("Origin", ORIGIN).send(body);
    const codeMail = () => memoryOutbox.filter((m) => m.to === `a${DOMAIN}` && m.templateKey === "auth.password_code").at(-1);
    memoryOutbox.length = 0;
    // The admin link flow sends manufacturers nothing; unknown addresses get the same answer and no e-mail.
    expect((await post("/api/auth/password/forgot", { email: `a${DOMAIN}` })).status).toBe(200);
    expect((await post("/api/auth/manufacturer/password/forgot", { email: `nobody${DOMAIN}`, locale: "en" })).body).toEqual({ ok: true });
    expect((await post("/api/auth/manufacturer/password/forgot", { email: `admin${DOMAIN}`, locale: "en" })).body).toEqual({ ok: true }); // admins: no code
    await processEmailQueue(20);
    expect(memoryOutbox.filter((m) => m.to.endsWith(DOMAIN))).toHaveLength(0);

    expect((await post("/api/auth/manufacturer/password/forgot", { email: `A${DOMAIN}`, locale: "en" })).status).toBe(200);
    await processEmailQueue(20);
    const code = codeMail()!.vars.code!;
    expect(code).toMatch(/^\d{6}$/);
    expect(codeMail()!.subject).toContain(code);
    const wrong = code === "000000" ? "000001" : "000000";
    const bad = await post("/api/auth/manufacturer/password/verify-code", { email: `a${DOMAIN}`, code: wrong });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatchObject({ code: "CODE_INVALID", details: [{ path: "code" }] });
    const ok = await post("/api/auth/manufacturer/password/verify-code", { email: `a${DOMAIN}`, code });
    expect(ok.status).toBe(200);
    expect((await post("/api/auth/manufacturer/password/verify-code", { email: `a${DOMAIN}`, code })).status).toBe(400); // single use
    expect((await post("/api/auth/password/reset", { token: ok.body.token, password: "weak" })).status).toBe(400);
    expect((await post("/api/auth/password/reset", { token: ok.body.token, password: "Code-reset-2026!" })).status).toBe(200);
    expect((await login(`a${DOMAIN}`, "Code-reset-2026!", "manufacturer")).r.status).toBe(200);

    // Five wrong tries make the code useless, even the right one afterwards.
    memoryOutbox.length = 0;
    await post("/api/auth/manufacturer/password/forgot", { email: `a${DOMAIN}`, locale: "nl" });
    await processEmailQueue(20);
    const second = codeMail()!;
    expect(second.subject).toContain("Uw code"); // in the language of the page
    const wrong2 = second.vars.code === "111111" ? "111112" : "111111";
    for (let i = 0; i < 5; i++) await post("/api/auth/manufacturer/password/verify-code", { email: `a${DOMAIN}`, code: wrong2 });
    expect((await post("/api/auth/manufacturer/password/verify-code", { email: `a${DOMAIN}`, code: second.vars.code })).status).toBe(400);
    // Restore the password the next test signs in with.
    await prisma.user.update({ where: { email: `a${DOMAIN}` }, data: { passwordHash: await (await import("argon2")).default.hash("Another-pass-2026!") } });
  });

  it("is signed out when the admin blocks sign-in, sets a new password or removes the sign-in", async () => {
    const m = await login(`a${DOMAIN}`, "Another-pass-2026!", "manufacturer");
    const body = { ...base(), name: "Test Maker A1", loginEmail: `a${DOMAIN}` };
    expect((await admin.send("put", `/api/admin/manufacturers/${mfrId}`, { ...body, canSignIn: false })).status).toBe(200);
    expect((await m.agent.get("/api/manufacturer/me")).status).toBe(401);
    expect((await login(`a${DOMAIN}`, "Another-pass-2026!", "manufacturer")).r.status).toBe(401);

    expect((await admin.send("put", `/api/admin/manufacturers/${mfrId}`, { ...body, canSignIn: true, password: MFR_PW })).status).toBe(200);
    expect((await login(`a${DOMAIN}`, MFR_PW, "manufacturer")).r.status).toBe(200);

    expect((await admin.send("put", `/api/admin/manufacturers/${mfrId}`, { ...body, loginEmail: "" })).status).toBe(200);
    expect(await prisma.user.count({ where: { email: `a${DOMAIN}` } })).toBe(0);
  });
});

describe("manufacturer area: products, units and history", () => {
  it("shows the manufacturer's own units with status, city, dates and history, without personal data or internal notes", async () => {
    // Sign-in again (the previous test removed it), a product with a unit, and an assignment with full details.
    expect((await admin.send("put", `/api/admin/manufacturers/${mfrId}`, { ...base(), name: "Test Maker A1", loginEmail: `a${DOMAIN}`, password: MFR_PW })).status).toBe(200);
    const category = await prisma.category.findFirstOrThrow();
    const product = await prisma.product.create({ data: { manufacturerId: mfrId, categoryId: category.id, modelNumber: "TM-1", translations: { create: [{ locale: "en", name: "Test Maker Concentrator", slug: `test-maker-concentrator-${Date.now()}` }] } } });
    const other = await prisma.manufacturer.create({ data: { name: "Test Maker Other", slug: `test-maker-other-${Date.now()}` } });
    const otherProduct = await prisma.product.create({ data: { manufacturerId: other.id, categoryId: category.id, translations: { create: [{ locale: "en", name: "Other product", slug: `test-maker-other-product-${Date.now()}` }] } } });
    const unit = await admin.send("post", "/api/admin/inventory/units", { productId: product.id, serialNumber: `TMK-${Date.now()}`, purpose: "LOAN" });
    expect(unit.status).toBe(201);
    const expected = new Date(Date.now() - 86_400_000 + 30 * 86_400_000).toISOString().slice(0, 10);
    expect((await admin.send("post", `/api/admin/assignments/units/${unit.body.id}/assign`, {
      contact: { name: "Henk Geheim", email: `henk${DOMAIN}`, phone: "0611112222", street: "Geheimstraat 9", postalCode: "9999 ZZ", city: "Utrecht" },
      expectedReturnAt: expected, notes: "Assignment note: patient prefers mornings",
    })).status).toBe(201);
    expect((await admin.send("post", `/api/admin/assignments/units/${unit.body.id}/notes`, { text: "Internal note: check the filter" })).status).toBe(201);

    const m = await login(`a${DOMAIN}`, MFR_PW, "manufacturer");
    const list = await m.agent.get("/api/manufacturer/products");
    expect(list.body.items).toEqual([expect.objectContaining({ id: product.id, name: "Test Maker Concentrator", units: 1, assigned: 1, available: 0 })]);

    const detail = await m.agent.get(`/api/manufacturer/products/${product.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.units[0]).toMatchObject({ condition: "ASSIGNED", timesAssigned: 1, current: { city: "Utrecht", overdue: false } });
    expect(detail.body.units[0].current.expectedReturnAt.slice(0, 10)).toBe(expected);
    expect(detail.body.events.map((e: { type: string }) => e.type)).toEqual(expect.arrayContaining(["RECEIVED", "ASSIGNED"]));

    const history = await m.agent.get(`/api/manufacturer/units/${unit.body.id}`);
    expect(history.status).toBe(200);
    expect(history.body).toMatchObject({ unit: { condition: "ASSIGNED" }, product: { id: product.id }, stats: { assignments: 1, returns: 0 }, current: { city: "Utrecht" } });
    for (const body of [list.body, detail.body, history.body]) {
      const text = JSON.stringify(body);
      for (const secret of ["Henk", "Geheim", "0611112222", "9999 ZZ", "henk@", "patient prefers", "Internal note"]) expect(text, secret).not.toContain(secret);
    }

    expect((await m.agent.get(`/api/manufacturer/products/${otherProduct.id}`)).status).toBe(404); // another manufacturer's product
    expect((await admin.get(`/api/manufacturer/products`)).status).toBe(403);
  });
});
