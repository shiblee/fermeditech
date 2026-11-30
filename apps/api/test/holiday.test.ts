// Phase 5d: holiday oxygen — consent, coverage rules, quotation link, reservations, travel documents, portal.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { prisma } from "../src/core/db.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@holiday-test.local";
const day = (o: number) => new Date(Date.now() + o * 86_400_000).toISOString().slice(0, 10);
let coordinator: Awaited<ReturnType<typeof signIn>>;
let sales: Awaited<ReturnType<typeof signIn>>;
let savedFeatures: unknown;
let unitId = "";

async function cleanup() {
  const customers = await prisma.customer.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  const ids = customers.map((c) => c.id);
  const reqs = await prisma.holidayRequest.findMany({ where: { customerId: { in: ids } }, select: { id: true } });
  await prisma.equipmentReservation.deleteMany({ where: { sourceId: { in: reqs.map((r) => r.id) } } });
  await prisma.quotation.deleteMany({ where: { customerId: { in: ids } } });
  await prisma.holidayRequest.deleteMany({ where: { customerId: { in: ids } } });
  await prisma.stockMovement.deleteMany({ where: { unit: { serialNumber: { startsWith: "HOL-TEST" } } } });
  await prisma.inventoryUnit.deleteMany({ where: { serialNumber: { startsWith: "HOL-TEST" } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.serviceDestination.deleteMany({ where: { country: "FR" } });
}

const form = (over: Record<string, unknown> = {}) => ({
  destinationCountry: "NL", destinationRegion: "", destinationCity: "Zandvoort", accommodationName: "Strandhotel", street: "Boulevard 1", postalCode: "2042 AA", accommodationPhone: "",
  accommodationType: "HOTEL", travelFrom: day(30), travelTo: day(37), arrivalTime: "15:00", departureTime: "10:00", isFlying: false,
  equipment: [{ type: "STATIONARY_CONCENTRATOR", quantity: 1, note: "" }], flowRate: "2 l/min", existingDevice: "", hcpConfirmed: true, healthDataConsent: true, notes: "",
  firstName: "Henk", lastName: "Reiziger", email: `henk${DOMAIN}`, phone: "0612345678", locale: "nl", privacyAck: true, website: "", startedAt: Date.now() - 60_000, ...over,
});
const submit = (b: object) => request(app).post("/api/public/holiday").set("Origin", ORIGIN).send(b);
const tr = (id: string, to: string, extra: object = {}) => coordinator.send("post", `/api/admin/holiday/${id}/transition`, { to, ...extra });
const idOf = async (reference: string) => (await prisma.holidayRequest.findUniqueOrThrow({ where: { reference } })).id;

beforeAll(async () => {
  await cleanup();
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
  await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), holidayDelivery: true } } });
  if (!(await prisma.serviceDestination.findFirst({ where: { country: "NL", region: null } }))) await prisma.serviceDestination.create({ data: { country: "NL", isCovered: true, leadTimeDays: 14 } });
  coordinator = await signIn(`coord${DOMAIN}`, await staffUser(`coord${DOMAIN}`, "holiday_coordinator"));
  sales = await signIn(`sales${DOMAIN}`, await staffUser(`sales${DOMAIN}`, "sales_executive"));
  const product = await prisma.product.findFirstOrThrow({ where: { deletedAt: null } });
  unitId = (await prisma.inventoryUnit.create({ data: { productId: product.id, serialNumber: "HOL-TEST-1", purpose: "RENTAL" } })).id;
});
afterAll(async () => {
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await cleanup();
  await prisma.$disconnect();
});

describe("holiday request form", () => {
  it("requires explicit consent for health data and a confirmed prescription", async () => {
    const r = await submit(form({ healthDataConsent: false, hcpConfirmed: false, equipment: [] }));
    expect(r.status).toBe(400);
    expect(r.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(["healthDataConsent", "hcpConfirmed", "equipment"]));
    expect((await submit(form({ travelFrom: day(-1) }))).status).toBe(400);
  });

  it("stores consent, a retention date and flags uncovered destinations for manual handling", async () => {
    const nl = await submit(form());
    expect(nl.status).toBe(201);
    expect(nl.body).toMatchObject({ covered: true, shortNotice: false });
    const h = await prisma.holidayRequest.findUniqueOrThrow({ where: { reference: nl.body.reference } });
    expect(h.healthDataConsentAt).toBeTruthy();
    expect(h.retentionUntil!.getTime()).toBeGreaterThan(h.travelTo.getTime());

    const fr = await submit(form({ destinationCountry: "fr", destinationCity: "Nice", travelFrom: day(5), travelTo: day(12) }));
    expect(fr.body).toMatchObject({ covered: false });
    const notes = await prisma.holidayStatusHistory.findMany({ where: { request: { reference: fr.body.reference }, isInternal: true } });
    expect(notes.some((n) => n.note?.includes("not in the standard delivery area"))).toBe(true);
  });
});

describe("coordination", () => {
  it("never confirms an uncovered destination without a recorded arrangement", async () => {
    const id = (await prisma.holidayRequest.findFirstOrThrow({ where: { destinationCountry: "FR", customer: { email: `henk${DOMAIN}` } } })).id;
    expect((await tr(id, "REQUIREMENTS_REVIEW")).status).toBe(200);
    expect((await tr(id, "AVAILABILITY_CONFIRMED")).status).toBe(400);
    expect((await tr(id, "AVAILABILITY_CONFIRMED", { note: "Partner Oxy-Côte levert, contact M. Dupont" })).status).toBe(200);
  });

  it("follows the quotation, reserves equipment once and generates documents from verified data", async () => {
    const id = (await prisma.holidayRequest.findFirstOrThrow({ where: { destinationCountry: "NL", customer: { email: `henk${DOMAIN}` } } })).id;
    await tr(id, "REQUIREMENTS_REVIEW");
    await tr(id, "AVAILABILITY_CONFIRMED");
    const customer = await prisma.customer.findUniqueOrThrow({ where: { email: `henk${DOMAIN}` } });
    const q = await coordinator.send("post", "/api/admin/quotations", { customerId: customer.id, sourceType: "HOLIDAY", sourceId: id, title: "Vakantielevering Zandvoort" });
    expect(q.status).toBe(201);
    await coordinator.send("put", `/api/admin/quotations/${q.body.id}`, { title: "Vakantielevering Zandvoort", validUntil: day(20), locale: "nl", items: [{ description: "Zuurstofconcentrator, 1 week incl. bezorging", quantity: 1, unitPriceCents: 19_500, vatRateBp: 900 }] });
    await coordinator.send("post", `/api/admin/quotations/${q.body.id}/transition`, { to: "PENDING_APPROVAL" });
    await sales.send("post", `/api/admin/quotations/${q.body.id}/transition`, { to: "SENT", sendEmail: false });
    expect((await prisma.holidayRequest.findUniqueOrThrow({ where: { id } })).status).toBe("QUOTATION");
    const token = (await prisma.quotation.findUniqueOrThrow({ where: { id: q.body.id } })).publicToken!;
    await request(app).post(`/api/public/quotations/${token}/decision`).set("Origin", ORIGIN).send({ decision: "ACCEPTED", name: "Henk Reiziger", agree: true });
    expect((await prisma.holidayRequest.findUniqueOrThrow({ where: { id } })).status).toBe("ACCEPTED");

    expect((await coordinator.send("post", `/api/admin/holiday/${id}/documents`, { kind: "CUSTOMS_DECLARATION" })).status).toBe(409); // nothing reserved
    expect((await tr(id, "EQUIPMENT_RESERVED")).status).toBe(400);
    expect((await tr(id, "EQUIPMENT_RESERVED", { unitIds: [unitId], notifyCustomer: true })).status).toBe(200);
    const doc = await coordinator.send("post", `/api/admin/holiday/${id}/documents`, { kind: "CUSTOMS_DECLARATION", locale: "en" });
    expect(doc.status).toBe(201);
    const pdf = await coordinator.get(`/api/admin/holiday/${id}/documents/${doc.body.id}`).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on("data", (d: Buffer) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");

    // A second trip in the same period cannot get the same unit.
    const other = await prisma.holidayRequest.findFirstOrThrow({ where: { destinationCountry: "FR", customer: { email: `henk${DOMAIN}` } } });
    await prisma.holidayRequest.update({ where: { id: other.id }, data: { travelFrom: new Date(`${day(32)}T00:00:00Z`), travelTo: new Date(`${day(34)}T00:00:00Z`), status: "ACCEPTED" } });
    expect((await tr(other.id, "EQUIPMENT_RESERVED", { unitIds: [unitId] })).status).toBe(409);
    const free = await coordinator.get(`/api/admin/holiday/${other.id}/units`);
    expect(free.body.items.map((u: { id: string }) => u.id)).not.toContain(unitId);
  });

  it("plans delivery and collection and releases the equipment on completion", async () => {
    const id = (await prisma.holidayRequest.findFirstOrThrow({ where: { destinationCountry: "NL", customer: { email: `henk${DOMAIN}` } } })).id;
    expect((await tr(id, "DELIVERY_SCHEDULED")).status).toBe(400);
    const deliver = new Date(`${day(29)}T10:00:00Z`).toISOString();
    expect((await coordinator.send("post", `/api/admin/holiday/${id}/schedules`, { kind: "DELIVERY", plannedAt: new Date(`${day(45)}T10:00:00Z`).toISOString() })).status).toBe(400); // after arrival
    expect((await coordinator.send("post", `/api/admin/holiday/${id}/schedules`, { kind: "DELIVERY", plannedAt: deliver, carrier: "Eigen bezorger" })).status).toBe(201);
    expect((await tr(id, "DELIVERY_SCHEDULED", { notifyCustomer: true })).status).toBe(200);
    expect((await tr(id, "DELIVERED")).status).toBe(200);
    expect((await tr(id, "COLLECTION")).status).toBe(400);
    await coordinator.send("post", `/api/admin/holiday/${id}/schedules`, { kind: "COLLECTION", plannedAt: new Date(`${day(37)}T12:00:00Z`).toISOString() });
    expect((await tr(id, "COLLECTION")).status).toBe(200);
    expect((await tr(id, "COMPLETED")).status).toBe(200);
    expect(await prisma.equipmentReservation.count({ where: { sourceId: id, releasedAt: null } })).toBe(0);
  });
});

describe("portal", () => {
  it("shows own requests, hides internal notes and offers documents only once equipment is reserved", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
    const user = await prisma.user.create({ data: { email: `henk${DOMAIN}`, type: "CUSTOMER", firstName: "Henk", lastName: "Reiziger", passwordHash: await argon2.hash(PASSWORD), emailVerifiedAt: new Date(), roles: { create: { roleId: role.id } } } });
    await prisma.customer.update({ where: { email: `henk${DOMAIN}` }, data: { userId: user.id } });
    const agent = request.agent(app);
    await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email: `henk${DOMAIN}`, password: PASSWORD });
    const list = await agent.get("/api/portal/holiday");
    expect(list.body.items).toHaveLength(2);
    const done = list.body.items.find((x: { status: string }) => x.status === "COMPLETED");
    const detail = await agent.get(`/api/portal/holiday/${done.id}`);
    expect(detail.body.documents).toHaveLength(1);
    expect(detail.body.internalNotes).toBeUndefined();
    expect(JSON.stringify(detail.body.history)).not.toContain("not in the standard delivery area");
    expect((await agent.get(`/api/portal/holiday/${done.id}/documents/${detail.body.documents[0].id}`)).status).toBe(200);
    const fr = list.body.items.find((x: { destinationCountry: string }) => x.destinationCountry === "FR");
    expect((await agent.get(`/api/portal/holiday/${fr.id}`)).body.documents).toEqual([]);

    const stranger = await prisma.customer.create({ data: { email: `x${DOMAIN}`, name: "X" } });
    const foreign = await prisma.holidayRequest.create({ data: { reference: `HOL-T-${Date.now()}`, customerId: stranger.id, status: "SUBMITTED", destinationCountry: "NL", destinationCity: "A", destinationAddress: {}, travelFrom: new Date(), travelTo: new Date(), equipment: {}, hcpConfirmed: true } });
    expect((await agent.get(`/api/portal/holiday/${foreign.id}`)).status).toBe(404);
  });
});
