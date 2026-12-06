// Holiday oxygen: the public form, the admin list and status workflow (as service requests), and the sender's details stored on the request.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { app, ORIGIN, signIn, adminUser } from "./helpers.js";

const DOMAIN = "@holiday-test.local";
const day = (o: number) => new Date(Date.now() + o * 86_400_000).toISOString().slice(0, 10);
let coordinator: Awaited<ReturnType<typeof signIn>>;
let savedFeatures: unknown;

async function cleanup() {
  const mine = { contactEmail: { endsWith: DOMAIN } };
  await prisma.holidayRequest.deleteMany({ where: mine });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.serviceDestination.deleteMany({ where: { country: "FR" } });
}

const form = (over: Record<string, unknown> = {}) => ({
  // The short website form: one name field, no consent checkboxes.
  destinationCountry: "NL", destinationCity: "Zandvoort", street: "Boulevard 1", postalCode: "2042 AA", travelFrom: day(30), travelTo: day(37),
  equipment: [{ type: "STATIONARY_CONCENTRATOR", quantity: 1, note: "" }], flowRate: "2 l/min", notes: "Zuurstof voor de vakantie",
  name: "Henk Reiziger", email: `henk${DOMAIN}`, phone: "0612345678", locale: "nl", website: "", startedAt: Date.now() - 60_000, ...over,
});
const submit = (b: object) => request(app).post("/api/public/holiday").set("Origin", ORIGIN).send(b);
const tr = (id: string, to: string, extra: object = {}) => coordinator.send("post", `/api/admin/holiday/${id}/transition`, { to, ...extra });

beforeAll(async () => {
  await cleanup();
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
  await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), holidayDelivery: true } } });
  if (!(await prisma.serviceDestination.findFirst({ where: { country: "NL", region: null } }))) await prisma.serviceDestination.create({ data: { country: "NL", isCovered: true, leadTimeDays: 14 } });
  coordinator = await signIn(`coord${DOMAIN}`, await adminUser(`coord${DOMAIN}`));
});
afterAll(async () => {
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await cleanup();
  await prisma.$disconnect();
});

describe("holiday request form", () => {
  it("requires a name, at least 5 characters of information and future dates", async () => {
    const r = await submit(form({ name: "", notes: "1" }));
    expect(r.status).toBe(400);
    expect(r.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(["name", "notes"]));
    expect((await submit(form({ travelFrom: day(-1) }))).status).toBe(400);
  });

  it("stores consent, a retention date and flags uncovered destinations for manual handling", async () => {
    const nl = await submit(form());
    expect(nl.status).toBe(201);
    expect(nl.body).toMatchObject({ covered: true, shortNotice: false });
    const h = await prisma.holidayRequest.findUniqueOrThrow({ where: { reference: nl.body.reference } });
    expect(h).toMatchObject({ contactName: "Henk Reiziger", contactEmail: `henk${DOMAIN}` });
    expect(h.healthDataConsentAt).toBeTruthy(); // sending the form is the consent, recorded with its time
    expect(h.privacyAckAt).toBeTruthy();
    expect(h.hcpConfirmed).toBe(false);
    expect(h.retentionUntil!.getTime()).toBeGreaterThan(h.travelTo.getTime());

    const fr = await submit(form({ destinationCountry: "fr", destinationCity: "Nice", travelFrom: day(5), travelTo: day(12) }));
    expect(fr.body).toMatchObject({ covered: false });
    const notes = await prisma.holidayStatusHistory.findMany({ where: { request: { reference: fr.body.reference }, isInternal: true } });
    expect(notes.some((n) => n.note?.includes("not in the standard delivery area"))).toBe(true);
  });

  it("accepts a request without an address or country (the website form no longer asks) and flags it for checking", async () => {
    const r = await submit(form({ destinationCountry: undefined, destinationCity: undefined, street: undefined, postalCode: undefined, email: `nocountry${DOMAIN}`, name: "Ria Zonder" }));
    expect(r.status).toBe(201);
    expect(r.body.covered).toBe(false);
    const h = await prisma.holidayRequest.findUniqueOrThrow({ where: { reference: r.body.reference }, include: { history: true } });
    expect(h.destinationCountry).toBeNull();
    expect(h.history.some((x) => x.note?.includes("No destination given"))).toBe(true);
  });
});

describe("admin", () => {
  it("lists requests newest first with the shared status list and a status filter", async () => {
    const list = await coordinator.get("/api/admin/holiday");
    expect(list.status).toBe(200);
    expect(list.body.statuses).toEqual(["SUBMITTED", "UNDER_REVIEW", "SCHEDULED", "IN_PROGRESS", "COMPLETED", "CLOSED", "CANCELLED"]);
    const times = list.body.items.map((x: { createdAt: string }) => Date.parse(x.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const submitted = await coordinator.get("/api/admin/holiday?status=SUBMITTED");
    expect(submitted.body.items.every((x: { status: string }) => x.status === "SUBMITTED")).toBe(true);
  });

  it("sets any status, keeps notes in the history and e-mails the customer only when asked", async () => {
    const id = (await prisma.holidayRequest.findFirstOrThrow({ where: { destinationCountry: "FR", contactEmail: `henk${DOMAIN}` } })).id;
    expect((await tr(id, "AVAILABILITY_CONFIRMED")).status).toBe(400); // old workflow statuses are gone
    expect((await tr(id, "SUBMITTED")).status).toBe(400); // same status without a note
    expect((await tr(id, "UNDER_REVIEW", { note: "Partner Oxy-Côte levert, contact M. Dupont", notifyCustomer: true })).status).toBe(200);
    expect((await tr(id, "UNDER_REVIEW", { note: "Internal: waiting for the partner's price" })).status).toBe(200);
    expect(await prisma.emailLog.count({ where: { templateKey: "holiday.update", relatedId: id } })).toBe(1);
    const d = await coordinator.get(`/api/admin/holiday/${id}`);
    expect(d.body.status).toBe("UNDER_REVIEW");
    expect(d.body.statusHistory.slice(0, 2)).toMatchObject([
      { fromStatus: "UNDER_REVIEW", toStatus: "UNDER_REVIEW", note: "Internal: waiting for the partner's price", notified: false, actor: "Test Admin" },
      { fromStatus: "SUBMITTED", toStatus: "UNDER_REVIEW", note: "Partner Oxy-Côte levert, contact M. Dupont", notified: true },
    ]);
  });
});

describe("request detail", () => {
  it("shows the sender on the request", async () => {
    const h = await prisma.holidayRequest.findFirstOrThrow({ where: { destinationCountry: "NL", contactEmail: `henk${DOMAIN}` } });
    const d = await coordinator.get(`/api/admin/holiday/${h.id}`);
    expect(d.body.contact).toMatchObject({ name: "Henk Reiziger", email: `henk${DOMAIN}` });
    expect(d.body.customer).toBeUndefined();
  });
});
