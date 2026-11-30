// Phase 5a: service requests, breakdowns, technicians, appointments, replacement units, portal view.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { prisma } from "../src/core/db.js";
import { memoryOutbox, processEmailQueue } from "../src/core/mail.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@service-test.local";

async function cleanup() {
  const customers = await prisma.customer.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  const ids = customers.map((c) => c.id);
  const srs = await prisma.serviceRequest.findMany({ where: { customerId: { in: ids } }, select: { id: true } });
  await prisma.equipmentReservation.deleteMany({ where: { sourceId: { in: srs.map((s) => s.id) } } });
  await prisma.stockMovement.deleteMany({ where: { unit: { serialNumber: { startsWith: "SVC-TEST" } } } });
  await prisma.inventoryUnit.deleteMany({ where: { serialNumber: { startsWith: "SVC-TEST" } } });
  await prisma.serviceRequest.deleteMany({ where: { customerId: { in: ids } } });
  await prisma.device.deleteMany({ where: { customerId: { in: ids } } });
  const users = await prisma.user.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  await prisma.technician.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
  await prisma.notification.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.emailLog.deleteMany({ where: { recipient: { endsWith: DOMAIN } } });
}

const form = (over: Record<string, unknown> = {}) => ({
  type: "MAINTENANCE", firstName: "Piet", lastName: "Puk", email: `piet${DOMAIN}`, phone: "06 1234 5678", organization: "",
  street: "Dorpsstraat 1", postalCode: "1234 AB", city: "Almere", manufacturerName: "Invacare", modelName: "Perfecto2 V", serialNumber: "SRV-0001",
  issueDescription: "Jaarlijks onderhoud graag", preferredDate: "", locale: "nl", privacyAck: true, website: "", startedAt: Date.now() - 10_000, ...over,
});
const submit = (body: object) => request(app).post("/api/public/service-requests").set("Origin", ORIGIN).send(body);

/** Staff-entered request (phone call) for the form customer; avoids the public form's rate limit. */
async function staffCreate(over: Record<string, unknown> = {}) {
  const customer = await prisma.customer.findUniqueOrThrow({ where: { email: `piet${DOMAIN}` } });
  const r = await manager.send("post", "/api/admin/service-requests", { type: "MAINTENANCE", customerId: customer.id, issueDescription: "Telefonische aanvraag", street: "Dorpsstraat 1", postalCode: "1234 AB", city: "Almere", ...over });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

/** A verified portal customer with a session. */
async function portalCustomer(email: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
  const user = await prisma.user.create({ data: { email, type: "CUSTOMER", firstName: "Port", lastName: "Al", passwordHash: await argon2.hash(PASSWORD), emailVerifiedAt: new Date(), roles: { create: { roleId: role.id } } } });
  const existing = await prisma.customer.findUnique({ where: { email } });
  const customer = existing
    ? await prisma.customer.update({ where: { id: existing.id }, data: { userId: user.id } })
    : await prisma.customer.create({ data: { email, name: "Port Al", userId: user.id } });
  const agent = request.agent(app);
  const login = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD });
  const csrf = login.body.csrf as string;
  return { customer, user, get: (u: string) => agent.get(u), send: (m: "post" | "put", u: string, b?: object) => agent[m](u).set("Origin", ORIGIN).set("x-csrf-token", csrf).send(b) };
}

let manager: Awaited<ReturnType<typeof signIn>>;
let tech: Awaited<ReturnType<typeof signIn>>;
let technicianId = "";

beforeAll(async () => {
  await cleanup();
  manager = await signIn(`mgr${DOMAIN}`, await staffUser(`mgr${DOMAIN}`, "service_manager"));
  const techSecret = await staffUser(`tech${DOMAIN}`, "service_technician");
  tech = await signIn(`tech${DOMAIN}`, techSecret);
  const techUser = await prisma.user.findUniqueOrThrow({ where: { email: `tech${DOMAIN}` } });
  const t = await manager.send("post", "/api/admin/technicians", { userId: techUser.id, region: "Flevoland", skills: ["Invacare"] });
  expect(t.status).toBe(201);
  technicianId = t.body.id;
});
afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("public service request form", () => {
  it("creates a referenced request, a customer record and an acknowledgement", async () => {
    memoryOutbox.length = 0;
    const r = await submit(form());
    expect(r.status).toBe(201);
    expect(r.body.reference).toMatch(/^SRV-\d{4}-\d{6}$/);
    const b = await submit(form({ type: "BREAKDOWN", issueDescription: "Apparaat geeft alarm en stopt" }));
    expect(b.body.reference).toMatch(/^BRK-/);
    const brk = await prisma.serviceRequest.findUniqueOrThrow({ where: { reference: b.body.reference } });
    expect(brk.priority).toBe("HIGH");
    expect(brk.preferredDate).toBeNull();
    expect(await prisma.customer.count({ where: { email: `piet${DOMAIN}` } })).toBe(1);
    await processEmailQueue(50);
    const ack = memoryOutbox.find((m) => m.to === `piet${DOMAIN}` && m.vars.reference === r.body.reference);
    expect(ack?.templateKey).toBe("service.received");
    expect(ack?.subject).toContain(r.body.reference);
  });

  it("validates contact, address and the privacy acknowledgement", async () => {
    const r = await submit(form({ phone: "", street: "", privacyAck: false, issueDescription: "" }));
    expect(r.status).toBe(400);
    const paths = r.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["phone", "street", "privacyAck", "issueDescription"]));
  });

  it("drops bot submissions silently", async () => {
    expect((await submit(form({ website: "x" }))).body.reference).toBeNull();
  });
});

describe("service workflow", () => {
  let id = "";
  let deviceId = "";

  beforeAll(async () => {
    const customer = await prisma.customer.findUniqueOrThrow({ where: { email: `piet${DOMAIN}` } });
    const device = await prisma.device.create({
      data: {
        customerId: customer.id, manufacturerName: "Invacare", modelName: "Perfecto2 V", serialNumber: "SRV-0002", serialNormalized: "SRV0002",
        ownershipType: "OWNED", registrationStatus: "APPROVED", operationalStatus: "ACTIVE", maintenanceIntervalMonths: 12,
      },
    });
    deviceId = device.id;
    const r = await submit(form({ serialNumber: "srv 0002" }));
    id = (await prisma.serviceRequest.findUniqueOrThrow({ where: { reference: r.body.reference } })).id;
  });

  it("links the customer's registered device by serial number", async () => {
    expect((await prisma.serviceRequest.findUniqueOrThrow({ where: { id } })).deviceId).toBe(deviceId);
  });

  it("enforces the workflow preconditions", async () => {
    const tr = (to: string, extra: object = {}) => manager.send("post", `/api/admin/service-requests/${id}/transition`, { to, ...extra });
    expect((await tr("COMPLETED")).status).toBe(409);
    expect((await tr("UNDER_REVIEW")).status).toBe(200);
    expect((await prisma.serviceRequest.findUniqueOrThrow({ where: { id } })).respondedAt).toBeTruthy();
    expect((await tr("SCHEDULED")).status).toBe(400); // no appointment yet

    memoryOutbox.length = 0;
    const start = new Date(Date.now() + 2 * 86_400_000);
    const appt = await manager.send("post", `/api/admin/service-requests/${id}/appointments`, { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 2 * 3600_000).toISOString(), notes: "Graag thuis zijn" });
    expect(appt.status).toBe(201);
    expect(appt.body.scheduled).toBe(true);
    await processEmailQueue(50);
    expect(memoryOutbox.some((m) => m.templateKey === "service.appointment" && m.to === `piet${DOMAIN}`)).toBe(true);

    expect((await tr("TECHNICIAN_ASSIGNED")).status).toBe(400); // nobody assigned
    expect((await manager.send("post", `/api/admin/service-requests/${id}/assign`, { technicianId })).status).toBe(201);
    expect((await tr("TECHNICIAN_ASSIGNED")).status).toBe(200);
  });

  it("limits technicians to their own jobs and to transitions they may make", async () => {
    const otherId = await staffCreate({ issueDescription: "Ander verzoek zonder monteur" });
    expect((await tech.get(`/api/admin/service-requests/${otherId}`)).status).toBe(404);
    const list = await tech.get("/api/admin/service-requests");
    expect(list.body.scope).toBe("assigned");
    expect(list.body.items.map((r: { id: string }) => r.id)).toEqual([id]);

    const tr = (to: string) => tech.send("post", `/api/admin/service-requests/${id}/transition`, { to });
    expect((await tr("IN_PROGRESS")).status).toBe(200);
    expect((await prisma.device.findUniqueOrThrow({ where: { id: deviceId } })).maintenanceStatus).toBe("UNDER_MAINTENANCE");
    expect((await tr("QUALITY_CHECK")).status).toBe(200);
    expect((await tech.send("post", `/api/admin/service-requests/${id}/assign`, { technicianId })).status).toBe(403);
    expect((await tr("COMPLETED")).status).toBe(403); // needs approve
  });

  it("requires a work report and a supervisor to complete, then updates the device", async () => {
    const tr = (to: string, extra: object = {}) => manager.send("post", `/api/admin/service-requests/${id}/transition`, { to, ...extra });
    expect((await tr("COMPLETED")).status).toBe(400); // no work performed
    const put = await tech.send("put", `/api/admin/service-requests/${id}`, {
      priority: "NORMAL", issueDescription: "Jaarlijks onderhoud graag", workPerformed: "Filters vervangen, zuurstofconcentratie gemeten (95%).",
      checklist: [{ item: "Filters vervangen", done: true }, { item: "Concentratie gemeten", done: true, note: "95%" }],
      partsRequired: [{ name: "Inlaatfilter", quantity: 1 }], costs: [{ description: "Arbeid", amountCents: 8500 }], deviceId,
    });
    expect(put.status).toBe(200);
    memoryOutbox.length = 0;
    expect((await tr("COMPLETED", { notifyCustomer: true, note: "Uw apparaat is weer in orde." })).status).toBe(200);
    const sr = await prisma.serviceRequest.findUniqueOrThrow({ where: { id } });
    expect(sr.resolvedAt).toBeTruthy();
    expect(sr.qualityApprovedBy).toBeTruthy();
    const d = await prisma.device.findUniqueOrThrow({ where: { id: deviceId } });
    expect(d.maintenanceStatus).toBe("OK");
    expect(d.lastMaintenanceAt?.toISOString().slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
    expect(d.nextMaintenanceAt).toBeTruthy(); // planned from the 12-month interval
    await processEmailQueue(50);
    expect(memoryOutbox.find((m) => m.templateKey === "service.update")?.text).toContain("Uw apparaat is weer in orde.");
  });
});

describe("breakdown replacement units", () => {
  it("reserves a unit once and releases it on closing", async () => {
    const product = await prisma.product.findFirstOrThrow({ where: { deletedAt: null } });
    const unit = await prisma.inventoryUnit.create({ data: { productId: product.id, serialNumber: "SVC-TEST-1", purpose: "RENTAL" } });
    const ida = await staffCreate({ type: "BREAKDOWN", issueDescription: "Geen zuurstof meer" });
    const idb = await staffCreate({ type: "BREAKDOWN", issueDescription: "Tweede storing" });
    const until = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const tr = (sid: string, to: string, extra: object = {}) => manager.send("post", `/api/admin/service-requests/${sid}/transition`, { to, ...extra });
    for (const sid of [ida!, idb!]) expect((await tr(sid, "ASSESSED")).status).toBe(200);

    const units = await manager.get(`/api/admin/service-requests/${ida}/replacement-units`);
    expect(units.body.items.map((u: { id: string }) => u.id)).toContain(unit.id);
    expect((await tr(ida!, "REPLACEMENT_ALLOCATED")).status).toBe(400);
    expect((await tr(ida!, "REPLACEMENT_ALLOCATED", { unitId: unit.id, replacementUntil: until })).status).toBe(200);
    const clash = await tr(idb!, "REPLACEMENT_ALLOCATED", { unitId: unit.id, replacementUntil: until });
    expect(clash.status).toBe(409);
    expect((await manager.get(`/api/admin/service-requests/${idb}/replacement-units`)).body.items.map((u: { id: string }) => u.id)).not.toContain(unit.id);

    await manager.send("post", `/api/admin/service-requests/${ida}/assign`, { technicianId });
    for (const to of ["DISPATCHED", "ON_SITE"]) expect((await tr(ida!, to)).status).toBe(200);
    await manager.send("put", `/api/admin/service-requests/${ida}`, { priority: "HIGH", issueDescription: "Geen zuurstof meer", workPerformed: "Compressor vervangen" });
    for (const to of ["RESOLVED", "CLOSED"]) expect((await tr(ida!, to)).status).toBe(200);
    expect(await prisma.equipmentReservation.count({ where: { sourceId: ida, releasedAt: null } })).toBe(0);
    expect((await tr(idb!, "REPLACEMENT_ALLOCATED", { unitId: unit.id, replacementUntil: until })).status).toBe(200);
  });
});

describe("portal service requests", () => {
  it("shows the customer their requests with public history only, and lets them cancel a new one", async () => {
    const c = await portalCustomer(`piet${DOMAIN}`);
    const list = await c.get("/api/portal/service-requests");
    expect(list.status).toBe(200);
    expect(list.body.total).toBeGreaterThanOrEqual(3);
    const completed = await prisma.serviceRequest.findFirstOrThrow({ where: { customerId: c.customer.id, status: "COMPLETED" } });
    const detail = await c.get(`/api/portal/service-requests/${completed.id}`);
    expect(detail.body.workPerformed).toContain("Filters vervangen");
    expect(detail.body.history.every((h: { toStatus: string }) => ["SUBMITTED", "SCHEDULED", "COMPLETED"].includes(h.toStatus))).toBe(true);
    expect(JSON.stringify(detail.body)).not.toContain("Test service_technician"); // staff names hidden

    const created = await c.send("post", "/api/portal/service-requests", { type: "REPAIR", issueDescription: "Display werkt niet", phone: "0612345678", street: "Dorpsstraat 1", postalCode: "1234 AB", city: "Almere" });
    expect(created.status).toBe(201);
    expect((await c.send("post", `/api/portal/service-requests/${created.body.id}/cancel`, {})).status).toBe(200);
    expect((await c.send("post", `/api/portal/service-requests/${completed.id}/cancel`, {})).status).toBe(409);

    const stranger = await portalCustomer(`stranger${DOMAIN}`);
    expect((await stranger.get(`/api/portal/service-requests/${completed.id}`)).status).toBe(404);
  });
});
