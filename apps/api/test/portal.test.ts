// Phase 4: customer accounts, portal scope, device registration workflow, QR, reminders, organizations.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { memoryOutbox, processEmailQueue } from "../src/core/mail.js";
import { runReminders } from "../src/modules/devices/service.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@portal-test.local";
const NEW_PASSWORD = "Another-secure-pass-42";

async function cleanup() {
  const users = await prisma.user.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  const customers = await prisma.customer.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  const cIds = customers.map((c) => c.id);
  await prisma.device.deleteMany({ where: { customerId: { in: cIds } } });
  await prisma.organization.deleteMany({ where: { name: { startsWith: "Portal Test" } } });
  await prisma.notification.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
  await prisma.authToken.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
  await prisma.customer.deleteMany({ where: { id: { in: cIds } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.emailLog.deleteMany({ where: { recipient: { endsWith: DOMAIN } } });
}

let savedFeatures: unknown;
async function setFeatures(patch: Record<string, boolean>) {
  const row = await prisma.setting.findUniqueOrThrow({ where: { key: "features" } });
  await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(row.value as object), ...patch } } });
}

/** Delivers queued e-mails and returns the last action link sent to `to`. */
async function lastLink(to: string, template: string) {
  await processEmailQueue(100);
  const m = [...memoryOutbox].reverse().find((x) => x.to === to && x.templateKey === template);
  expect(m, `expected ${template} e-mail to ${to}`).toBeTruthy();
  return new URL(m!.vars.actionUrl!);
}

function customerAgent() {
  const agent = request.agent(app);
  let csrf = "";
  return {
    agent,
    async login(email: string, password = PASSWORD) {
      const r = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password });
      csrf = r.body.csrf;
      return r;
    },
    setCsrf(v: string) { csrf = v; },
    get: (url: string) => agent.get(url),
    send: (method: "post" | "put" | "delete", url: string, body?: unknown) => agent[method](url).set("Origin", ORIGIN).set("x-csrf-token", csrf).send(body as object),
  };
}

async function register(email: string, firstName = "Anna") {
  return request(app).post("/api/auth/register").set("Origin", ORIGIN).send({
    firstName, lastName: "Test", email, password: PASSWORD, locale: "nl", privacyAck: true,
  });
}

/** Registers, verifies and signs in a portal customer. */
async function verifiedCustomer(email: string, firstName = "Anna") {
  expect((await register(email, firstName)).status).toBe(201);
  const link = await lastLink(email, "auth.verify_email");
  const v = await request(app).post("/api/auth/verify-email").set("Origin", ORIGIN).send({ token: link.searchParams.get("token") });
  expect(v.status).toBe(200);
  const c = customerAgent();
  expect((await c.login(email)).status).toBe(200);
  return c;
}

const device = (over: Record<string, unknown> = {}) => ({
  manufacturerName: "Invacare", modelName: "Perfecto2 V", serialNumber: "PV-2024-0001", ownershipType: "OWNED", ...over,
});

let admin: Awaited<ReturnType<typeof signIn>>;

beforeAll(async () => {
  await cleanup();
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
  await setFeatures({ customerRegistration: true, deviceRegistration: true });
  const secret = await staffUser(`svc${DOMAIN}`, "service_manager");
  admin = await signIn(`svc${DOMAIN}`, secret);
});
afterAll(async () => {
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await cleanup();
  await prisma.$disconnect();
});

describe("customer accounts", () => {
  it("refuses registration while the feature is off", async () => {
    await setFeatures({ customerRegistration: false });
    const r = await register(`closed${DOMAIN}`);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("REGISTRATION_CLOSED");
    await setFeatures({ customerRegistration: true });
  });

  it("requires a verified e-mail address before the portal opens, then links a CRM customer", async () => {
    const email = `anna${DOMAIN}`;
    // An existing CRM record (from a contact form) is reused, not duplicated.
    await prisma.customer.create({ data: { email, name: "Anna (from form)" } });
    expect((await register(email)).status).toBe(201);
    const c = customerAgent();
    expect((await c.login(email)).status).toBe(200);
    const blocked = await c.get("/api/portal/overview");
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("EMAIL_UNVERIFIED");

    const link = await lastLink(email, "auth.verify_email");
    expect(link.pathname).toBe("/portal/verify");
    expect((await request(app).post("/api/auth/verify-email").set("Origin", ORIGIN).send({ token: link.searchParams.get("token") })).status).toBe(200);
    // The token is single-use.
    expect((await request(app).post("/api/auth/verify-email").set("Origin", ORIGIN).send({ token: link.searchParams.get("token") })).status).toBe(400);

    expect((await c.get("/api/portal/overview")).status).toBe(200);
    const customers = await prisma.customer.findMany({ where: { email } });
    expect(customers).toHaveLength(1);
    expect(customers[0]!.userId).toBeTruthy();
  });

  it("does not reveal whether an address is registered", async () => {
    const again = await register(`anna${DOMAIN}`);
    expect(again.status).toBe(201);
    expect(again.body).toEqual({ ok: true });
    const forgotUnknown = await request(app).post("/api/auth/password/forgot").set("Origin", ORIGIN).send({ email: `nobody${DOMAIN}` });
    expect(forgotUnknown.status).toBe(200);
    expect(forgotUnknown.body).toEqual({ ok: true });
  });

  it("resets a password with a single-use link and signs out other sessions", async () => {
    const email = `anna${DOMAIN}`;
    const old = customerAgent();
    await old.login(email);
    expect((await request(app).post("/api/auth/password/forgot").set("Origin", ORIGIN).send({ email })).status).toBe(200);
    const link = await lastLink(email, "auth.password_reset");
    expect(link.pathname).toBe("/portal/reset-password");
    const token = link.searchParams.get("token");
    const weak = await request(app).post("/api/auth/password/reset").set("Origin", ORIGIN).send({ token, password: "short" });
    expect(weak.status).toBe(400);
    expect((await request(app).post("/api/auth/password/reset").set("Origin", ORIGIN).send({ token, password: NEW_PASSWORD })).status).toBe(200);
    expect((await request(app).post("/api/auth/password/reset").set("Origin", ORIGIN).send({ token, password: NEW_PASSWORD })).status).toBe(400);
    expect((await old.get("/api/portal/overview")).status).toBe(401);
    expect((await customerAgent().login(email, PASSWORD)).status).toBe(401);
    expect((await customerAgent().login(email, NEW_PASSWORD)).status).toBe(200);
  });

  it("keeps staff out of the portal and customers out of the admin", async () => {
    expect((await admin.get("/api/portal/overview")).body.error.code).toBe("NOT_A_CUSTOMER");
    const c = customerAgent();
    await c.login(`anna${DOMAIN}`, NEW_PASSWORD);
    expect((await c.get("/api/admin/devices")).status).toBe(403);
  });
});

describe("device registration", () => {
  let anna: ReturnType<typeof customerAgent>;
  let bob: ReturnType<typeof customerAgent>;
  let deviceId = "";

  beforeAll(async () => {
    anna = customerAgent();
    await anna.login(`anna${DOMAIN}`, NEW_PASSWORD);
    bob = await verifiedCustomer(`bob${DOMAIN}`, "Bob");
  });

  it("registers a device with a reference and rejects duplicate serials in any spelling", async () => {
    const r = await anna.send("post", "/api/portal/devices", device());
    expect(r.status).toBe(201);
    expect(r.body.reference).toMatch(/^DEV-\d{4}-\d{6}$/);
    deviceId = r.body.id;
    const dup = await bob.send("post", "/api/portal/devices", device({ serialNumber: "pv 2024 0001", manufacturerName: "INVACARE" }));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("DUPLICATE_SERIAL");
    expect(JSON.stringify(dup.body)).not.toContain("anna");
  });

  it("hides devices from other customers (404, not 403)", async () => {
    expect((await bob.get(`/api/portal/devices/${deviceId}`)).status).toBe(404);
    expect((await bob.send("put", `/api/portal/devices/${deviceId}`, device())).status).toBe(404);
    expect((await bob.get("/api/portal/devices")).body.total).toBe(0);
    expect((await anna.get("/api/portal/devices")).body.total).toBe(1);
  });

  it("follows the registration workflow with customer-facing notes", async () => {
    const tr = (to: string, note = "") => admin.send("post", `/api/admin/devices/${deviceId}/registration`, { to, note });
    expect((await tr("APPROVED")).status).toBe(409); // must be verified first
    expect((await tr("VERIFICATION_PENDING")).status).toBe(200);
    expect((await tr("CORRECTION_REQUESTED")).status).toBe(400); // a note is required
    expect((await tr("CORRECTION_REQUESTED", "Please add the purchase date from your invoice.")).status).toBe(200);
    const mail = await lastLink(`anna${DOMAIN}`, "device.correction_requested");
    expect(mail.pathname).toBe(`/portal/devices/${deviceId}`);
    const detail = await anna.get(`/api/portal/devices/${deviceId}`);
    expect(detail.body.canEdit).toBe(true);
    expect(detail.body.history[0].note).toContain("purchase date");
    expect(detail.body.history[0].actor).toBe("Fermeditech"); // staff names are not exposed

    expect((await anna.send("put", `/api/portal/devices/${deviceId}`, device({ purchaseDate: "2024-03-01", warrantyUntil: "2027-03-01" }))).status).toBe(200);
    expect((await prisma.device.findUniqueOrThrow({ where: { id: deviceId } })).registrationStatus).toBe("SUBMITTED");
    expect((await tr("VERIFICATION_PENDING")).status).toBe(200);
    expect((await tr("APPROVED")).status).toBe(200);
    await lastLink(`anna${DOMAIN}`, "device.approved");

    const d = await prisma.device.findUniqueOrThrow({ where: { id: deviceId } });
    expect(d.operationalStatus).toBe("ACTIVE");
    expect(d.qrToken).toMatch(/^[A-Za-z0-9_-]{24}$/);
    // Approved registrations are locked for the customer.
    expect((await anna.send("put", `/api/portal/devices/${deviceId}`, device())).status).toBe(409);
    // The warranty date produces a schedule.
    expect(await prisma.maintenanceSchedule.count({ where: { deviceId, kind: "WARRANTY_EXPIRY", completedAt: null } })).toBe(1);
  });

  it("serves a QR page without any personal data", async () => {
    const d = await prisma.device.findUniqueOrThrow({ where: { id: deviceId }, include: { customer: true } });
    const r = await request(app).get(`/api/public/devices/${d.qrToken}`);
    expect(r.status).toBe(200);
    expect(r.body.modelName).toBe("Perfecto2 V");
    const body = JSON.stringify(r.body);
    expect(body).not.toContain(d.customer.email);
    expect(body).not.toContain("Anna");
    expect(body).not.toContain(d.serialNumber); // only the last 4 characters
    expect((await request(app).get("/api/public/devices/not-a-real-token-123456")).status).toBe(404);
    // The customer sees the QR code too.
    expect((await anna.get(`/api/portal/devices/${deviceId}/qr`)).body.dataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it("sends each maintenance reminder once and flags the device as due", async () => {
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const d = await admin.get(`/api/admin/devices/${deviceId}`);
    const put = await admin.send("put", `/api/admin/devices/${deviceId}`, {
      ...device({ purchaseDate: "2024-03-01", warrantyUntil: "2027-03-01" }), nextMaintenanceAt: soon, maintenanceIntervalMonths: 12, ownershipType: d.body.ownershipType,
    });
    expect(put.status).toBe(200);
    memoryOutbox.length = 0;
    const first = await runReminders();
    expect(first.sent).toBeGreaterThanOrEqual(1);
    await processEmailQueue(100);
    expect(memoryOutbox.filter((m) => m.templateKey === "device.reminder" && m.to === `anna${DOMAIN}`)).toHaveLength(1);
    const second = await runReminders();
    expect(second.sent).toBe(0);
    expect((await prisma.device.findUniqueOrThrow({ where: { id: deviceId } })).maintenanceStatus).toBe("MAINTENANCE_DUE");
    const notes = await anna.get("/api/portal/notifications?unread=1");
    expect(notes.body.items.some((n: { kind: string }) => n.kind === "reminder.maintenance")).toBe(true);
  });

  it("records completed maintenance and plans the next date from the interval", async () => {
    const r = await admin.send("post", `/api/admin/devices/${deviceId}/maintenance`, { action: "COMPLETE", date: "2026-11-30" });
    expect(r.status).toBe(200);
    const d = await prisma.device.findUniqueOrThrow({ where: { id: deviceId } });
    expect(d.maintenanceStatus).toBe("OK");
    expect(d.nextMaintenanceAt?.toISOString().slice(0, 10)).toBe("2027-11-30");
    const open = await prisma.maintenanceSchedule.findMany({ where: { deviceId, kind: "MAINTENANCE", completedAt: null } });
    expect(open.map((o) => o.dueAt.toISOString().slice(0, 10))).toEqual(["2027-11-30"]);
  });

  it("transfers ownership with history and notifies the new owner", async () => {
    const bobCustomer = await prisma.customer.findUniqueOrThrow({ where: { email: `bob${DOMAIN}` } });
    const r = await admin.send("post", `/api/admin/devices/${deviceId}/transfer`, { customerId: bobCustomer.id, reason: "Device sold" });
    expect(r.status).toBe(200);
    await lastLink(`bob${DOMAIN}`, "device.transferred");
    expect((await anna.get(`/api/portal/devices/${deviceId}`)).status).toBe(404);
    expect((await bob.get(`/api/portal/devices/${deviceId}`)).status).toBe(200);
    expect(await prisma.deviceOwnershipHistory.count({ where: { deviceId } })).toBe(1);
  });
});

describe("organizations", () => {
  let orgId = "";
  let carol: ReturnType<typeof customerAgent>;
  let dave: ReturnType<typeof customerAgent>;

  it("lets an organization admin invite staff who then share the organization's devices", async () => {
    const o = await admin.send("post", "/api/admin/organizations", { name: "Portal Test Zorggroep", type: "NURSING_HOME" });
    // service_manager only views organizations
    expect(o.status).toBe(403);
    const secret = await staffUser(`support${DOMAIN}`, "super_admin");
    const sa = await signIn(`support${DOMAIN}`, secret);
    const created = await sa.send("post", "/api/admin/organizations", { name: "Portal Test Zorggroep", type: "NURSING_HOME" });
    expect(created.status).toBe(201);
    orgId = created.body.id;

    carol = await verifiedCustomer(`carol${DOMAIN}`, "Carol");
    const add = await sa.send("post", `/api/admin/organizations/${orgId}/members`, { email: `carol${DOMAIN}`, firstName: "Carol", lastName: "Test", role: "ORG_ADMIN" });
    expect(add.status).toBe(201);
    expect(add.body.invited).toBe(false); // existing verified customer: added directly

    const loc = await carol.send("post", `/api/portal/organizations/${orgId}/locations`, { name: "Locatie Noord", street: "Hoofdweg 1", postalCode: "1000 AA", city: "Amsterdam" });
    expect(loc.status).toBe(201);
    const invite = await carol.send("post", `/api/portal/organizations/${orgId}/members`, { email: `dave${DOMAIN}`, firstName: "Dave", lastName: "Test", role: "ORG_STAFF" });
    expect(invite.status).toBe(201);
    expect(invite.body.invited).toBe(true);

    const link = await lastLink(`dave${DOMAIN}`, "org.invite");
    expect(link.pathname).toBe("/portal/invite");
    const token = link.searchParams.get("token");
    const info = await request(app).get(`/api/auth/invite?token=${token}`);
    expect(info.body.organizations).toEqual(["Portal Test Zorggroep"]);
    dave = customerAgent();
    const accept = await dave.agent.post("/api/auth/invite/accept").set("Origin", ORIGIN).send({ token, firstName: "Dave", lastName: "Test", password: PASSWORD, privacyAck: true });
    expect(accept.status).toBe(200);
    dave.setCsrf(accept.body.csrf);

    const reg = await carol.send("post", "/api/portal/devices", device({ serialNumber: "ORG-0001", organizationId: orgId, locationId: loc.body.id }));
    expect(reg.status).toBe(201);
    const list = await dave.get("/api/portal/devices");
    expect(list.body.items.map((d: { id: string }) => d.id)).toContain(reg.body.id);
  });

  it("limits organization staff to viewing", async () => {
    const detail = await dave.get(`/api/portal/organizations/${orgId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.isAdmin).toBe(false);
    expect(detail.body.members.every((m: { email?: string }) => m.email === undefined)).toBe(true);
    expect((await dave.send("post", `/api/portal/organizations/${orgId}/members`, { email: `eve${DOMAIN}`, firstName: "Eve", lastName: "Test", role: "ORG_ADMIN" })).status).toBe(403);
    expect((await dave.send("post", `/api/portal/organizations/${orgId}/locations`, { name: "X", street: "Y 1", postalCode: "1000 AA", city: "Z" })).status).toBe(403);
  });

  it("keeps at least one organization admin", async () => {
    const carolId = (await prisma.user.findUniqueOrThrow({ where: { email: `carol${DOMAIN}` } })).id;
    expect((await carol.send("delete", `/api/portal/organizations/${orgId}/members/${carolId}`)).status).toBe(409);
    expect((await carol.send("put", `/api/portal/organizations/${orgId}/members/${carolId}`, { role: "ORG_STAFF" })).status).toBe(409);
  });

  it("removes access to organization devices when a member leaves", async () => {
    const daveId = (await prisma.user.findUniqueOrThrow({ where: { email: `dave${DOMAIN}` } })).id;
    expect((await dave.send("delete", `/api/portal/organizations/${orgId}/members/${daveId}`)).status).toBe(204);
    expect((await dave.get("/api/portal/devices")).body.total).toBe(0);
    expect((await dave.get(`/api/portal/organizations/${orgId}`)).status).toBe(404);
  });
});
