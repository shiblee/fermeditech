// Phase 5c: rentals — availability, unit allocation, overlap-proof confirmation, extension, return and inspection.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { prisma } from "../src/core/db.js";
import { memoryOutbox, processEmailQueue } from "../src/core/mail.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@rental-test.local";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

let productId = "";
let wasRentable = false;
let unitA = "";
let unitB = "";
let mgr: Awaited<ReturnType<typeof signIn>>;
let savedFeatures: unknown;

async function cleanup() {
  const customers = await prisma.customer.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  const ids = customers.map((c) => c.id);
  const bookings = await prisma.rentalBooking.findMany({ where: { customerId: { in: ids } }, select: { id: true } });
  await prisma.equipmentReservation.deleteMany({ where: { sourceId: { in: bookings.map((b) => b.id) } } });
  await prisma.quotation.deleteMany({ where: { customerId: { in: ids } } });
  await prisma.rentalBooking.deleteMany({ where: { customerId: { in: ids } } });
  await prisma.stockMovement.deleteMany({ where: { unit: { serialNumber: { startsWith: "RNT-TEST" } } } });
  await prisma.equipmentReservation.deleteMany({ where: { unit: { serialNumber: { startsWith: "RNT-TEST" } } } });
  await prisma.inventoryUnit.deleteMany({ where: { serialNumber: { startsWith: "RNT-TEST" } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.emailLog.deleteMany({ where: { recipient: { endsWith: DOMAIN } } });
}

const form = (over: Record<string, unknown> = {}) => ({
  productId, startsAt: day(10), endsAt: day(16), deliveryMethod: "DELIVERY", firstName: "Ria", lastName: "Huur", email: `ria${DOMAIN}`, phone: "0612345678",
  street: "Laan 5", postalCode: "1300 AA", city: "Almere", notes: "", locale: "nl", privacyAck: true, website: "", startedAt: Date.now() - 10_000, ...over,
});
const submit = (body: object) => request(app).post("/api/public/rentals").set("Origin", ORIGIN).send(body);
const avail = (from: string, to: string) => request(app).get(`/api/public/rentals/availability?productId=${productId}&from=${from}&to=${to}`);

/** Staff-created booking (avoids the public form's rate limit). */
async function staffBooking(from: string, to: string) {
  const customer = await prisma.customer.findUniqueOrThrow({ where: { email: `ria${DOMAIN}` } });
  const r = await mgr.send("post", "/api/admin/rentals", { customerId: customer.id, productIds: [productId], startsAt: from, endsAt: to, deliveryMethod: "PICKUP" });
  expect(r.status).toBe(201);
  return r.body.id as string;
}
const itemOf = async (bookingId: string) => (await prisma.rentalItem.findFirstOrThrow({ where: { bookingId } })).id;
const allocate = (bookingId: string, itemId: string, unitId: string) => mgr.send("put", `/api/admin/rentals/${bookingId}/items/${itemId}/unit`, { unitId });
const tr = (bookingId: string, to: string, extra: object = {}) => mgr.send("post", `/api/admin/rentals/${bookingId}/transition`, { to, ...extra });

beforeAll(async () => {
  await cleanup();
  const product = await prisma.product.findFirstOrThrow({ where: { deletedAt: null, translations: { some: { status: "PUBLISHED" } } } }).catch(async () => {
    const p = await prisma.product.findFirstOrThrow({ where: { deletedAt: null }, include: { translations: true } });
    await prisma.productTranslation.updateMany({ where: { productId: p.id, locale: "nl" }, data: { status: "PUBLISHED" } });
    return p;
  });
  productId = product.id;
  wasRentable = product.rentalEnabled;
  await prisma.product.update({ where: { id: productId }, data: { rentalEnabled: true } });
  unitA = (await prisma.inventoryUnit.create({ data: { productId, serialNumber: "RNT-TEST-A", purpose: "RENTAL" } })).id;
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
  mgr = await signIn(`mgr${DOMAIN}`, await staffUser(`mgr${DOMAIN}`, "rental_manager"));
});
afterAll(async () => {
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await prisma.product.update({ where: { id: productId }, data: { rentalEnabled: wasRentable } });
  await cleanup();
  await prisma.$disconnect();
});

describe("public rental requests", () => {
  it("are refused while the feature is off", async () => {
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), rentalInquiries: false } } });
    expect((await submit(form())).status).toBe(403);
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), rentalInquiries: true } } });
  });

  it("validate the period and the delivery address", async () => {
    const past = await submit(form({ startsAt: day(-2) }));
    expect(past.status).toBe(400);
    const r = await submit(form({ street: "", postalCode: "", endsAt: day(8) }));
    expect(r.status).toBe(400);
    expect(r.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(["street"]));
  });

  it("create a referenced booking and acknowledge it", async () => {
    memoryOutbox.length = 0;
    const r = await submit(form());
    expect(r.status).toBe(201);
    expect(r.body.reference).toMatch(/^RNT-\d{4}-\d{6}$/);
    await processEmailQueue(50);
    expect(memoryOutbox.find((m) => m.templateKey === "rental.received")?.to).toBe(`ria${DOMAIN}`);
  });
});

describe("booking workflow", () => {
  let first = "";

  it("reports availability as a yes/no answer", async () => {
    const r = await avail(day(30), day(35));
    expect(r.body).toEqual({ available: true });
  });

  it("confirms only fully allocated bookings and blocks double bookings at database level", async () => {
    first = await staffBooking(day(30), day(35));
    const second = await staffBooking(day(33), day(40));
    expect((await tr(first, "CONFIRMED")).status).toBe(400); // nothing allocated
    // Both bookings are allocated the same unit while still unconfirmed…
    expect((await allocate(first, await itemOf(first), unitA)).status).toBe(200);
    expect((await allocate(second, await itemOf(second), unitA)).status).toBe(200);
    expect((await tr(first, "CONFIRMED")).status).toBe(200);
    // …and the second confirmation is refused by the exclusion constraint.
    const clash = await tr(second, "CONFIRMED");
    expect(clash.status).toBe(409);
    expect(await prisma.equipmentReservation.count({ where: { sourceId: second } })).toBe(0);
    // The unit no longer shows as available for the overlapping period, but is free the day after the return.
    expect((await avail(day(33), day(34))).body.available).toBe(false);
    expect((await avail(day(36), day(38))).body.available).toBe(true);
    const free = await mgr.get(`/api/admin/rentals/${second}/items/${await itemOf(second)}/units`);
    expect(free.body.items.map((u: { id: string }) => u.id)).not.toContain(unitA);
  });

  it("hands out, refuses a conflicting extension, then extends", async () => {
    const later = await staffBooking(day(38), day(45));
    unitB = (await prisma.inventoryUnit.create({ data: { productId, serialNumber: "RNT-TEST-B", purpose: "RENTAL" } })).id;
    await allocate(later, await itemOf(later), unitA);
    expect((await tr(later, "CONFIRMED")).status).toBe(200);

    expect((await tr(first, "OUT", { notifyCustomer: true, note: "Afgeleverd" })).status).toBe(200);
    expect((await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitA } })).condition).toBe("RENTED");
    expect((await tr(first, "EXTENDED", { endsAt: day(40) })).status).toBe(409); // collides with "later"
    expect((await tr(first, "EXTENDED", { endsAt: day(37) })).status).toBe(200);
    const b = await prisma.rentalBooking.findUniqueOrThrow({ where: { id: first } });
    expect(b.endsAt.toISOString().slice(0, 10)).toBe(day(38)); // end-exclusive
  });

  it("requires an inspection after return and marks damaged units", async () => {
    expect((await tr(first, "RETURNED")).status).toBe(200);
    expect((await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitA } })).condition).toBe("IN_MAINTENANCE");
    expect(await prisma.equipmentReservation.count({ where: { sourceId: first, releasedAt: null } })).toBe(0);
    expect((await tr(first, "INSPECTED")).status).toBe(400);
    expect((await tr(first, "INSPECTED", { inspection: [{ unitId: unitA, ok: false, notes: "Behuizing gebarsten" }] })).status).toBe(200);
    expect((await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitA } })).condition).toBe("DAMAGED");
    expect((await tr(first, "DAMAGE_REPORTED")).status).toBe(400); // needs a note
    expect((await tr(first, "DAMAGE_REPORTED", { note: "Schade gemeld aan klant" })).status).toBe(200);
    expect((await tr(first, "CLOSED")).status).toBe(200);
    // A damaged unit is not offered for new bookings.
    expect((await avail(day(60), day(62))).body.available).toBe(true); // unit B is still free
    await prisma.inventoryUnit.update({ where: { id: unitB }, data: { condition: "DAMAGED" } });
    expect((await avail(day(60), day(62))).body.available).toBe(false);
  });
});

describe("quotations and portal", () => {
  it("moves a requested rental to QUOTED when its quotation is sent", async () => {
    await prisma.inventoryUnit.update({ where: { id: unitB }, data: { condition: "AVAILABLE" } });
    const id = await staffBooking(day(70), day(75));
    const customer = await prisma.customer.findUniqueOrThrow({ where: { email: `ria${DOMAIN}` } });
    const sales = await signIn(`sales${DOMAIN}`, await staffUser(`sales${DOMAIN}`, "sales_executive"));
    const q = await sales.send("post", "/api/admin/quotations", { customerId: customer.id, sourceType: "RENTAL", sourceId: id, title: "Huur concentrator" });
    await sales.send("put", `/api/admin/quotations/${q.body.id}`, { title: "Huur concentrator", validUntil: day(20), locale: "nl", items: [{ description: "Huur per week", quantity: 1, unitPriceCents: 4500, vatRateBp: 2100, unit: "WEEK" }] });
    await sales.send("post", `/api/admin/quotations/${q.body.id}/transition`, { to: "PENDING_APPROVAL" });
    expect((await sales.send("post", `/api/admin/quotations/${q.body.id}/transition`, { to: "SENT", sendEmail: false })).status).toBe(200);
    expect((await prisma.rentalBooking.findUniqueOrThrow({ where: { id } })).status).toBe("QUOTED");
  });

  it("lets the customer see and cancel their own requests only", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
    const user = await prisma.user.create({ data: { email: `ria${DOMAIN}`, type: "CUSTOMER", firstName: "Ria", lastName: "Huur", passwordHash: await argon2.hash(PASSWORD), emailVerifiedAt: new Date(), roles: { create: { roleId: role.id } } } });
    await prisma.customer.update({ where: { email: `ria${DOMAIN}` }, data: { userId: user.id } });
    const agent = request.agent(app);
    const login = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email: `ria${DOMAIN}`, password: PASSWORD });
    const list = await agent.get("/api/portal/rentals");
    expect(list.body.items.length).toBeGreaterThanOrEqual(4);
    const requested = list.body.items.find((b: { status: string }) => b.status === "REQUESTED");
    const closed = list.body.items.find((b: { status: string }) => b.status === "CLOSED");
    const detail = await agent.get(`/api/portal/rentals/${closed.id}`);
    expect(detail.body.history.every((h: { toStatus: string }) => !["CONFIRMED", "RETURNED"].includes(h.toStatus))).toBe(true); // internal steps hidden
    const send = (url: string) => agent.post(url).set("Origin", ORIGIN).set("x-csrf-token", login.body.csrf).send({});
    expect((await send(`/api/portal/rentals/${closed.id}/cancel`)).status).toBe(409);
    expect((await send(`/api/portal/rentals/${requested.id}/cancel`)).status).toBe(200);

    const other = await prisma.customer.create({ data: { email: `other${DOMAIN}`, name: "Other" } });
    const foreign = await mgr.send("post", "/api/admin/rentals", { customerId: other.id, productIds: [productId], startsAt: day(80), endsAt: day(81), deliveryMethod: "PICKUP" });
    expect((await agent.get(`/api/portal/rentals/${foreign.body.id}`)).status).toBe(404);
  });
});
