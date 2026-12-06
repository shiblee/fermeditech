// Service requests and breakdowns: public form, admin status changes with history; the sender is stored on the request.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { memoryOutbox, processEmailQueue } from "../src/core/mail.js";
import { app, ORIGIN, signIn, adminUser } from "./helpers.js";

const DOMAIN = "@service-test.local";

async function cleanup() {
  const mine = { contactEmail: { endsWith: DOMAIN } };
  await prisma.stockMovement.deleteMany({ where: { unit: { serialNumber: { startsWith: "SVC-TEST" } } } });
  await prisma.inventoryUnit.deleteMany({ where: { serialNumber: { startsWith: "SVC-TEST" } } });
  await prisma.serviceRequest.deleteMany({ where: mine });
  const users = await prisma.user.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  await prisma.technician.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.emailLog.deleteMany({ where: { recipient: { endsWith: DOMAIN } } });
}

const form = (over: Record<string, unknown> = {}) => ({
  type: "MAINTENANCE", name: "Piet Puk", email: `piet${DOMAIN}`, phone: "06 1234 5678", organization: "",
  street: "Dorpsstraat 1", postalCode: "1234 AB", city: "Almere", manufacturerName: "Invacare", modelName: "Perfecto2 V", serialNumber: "SRV-0001",
  issueDescription: "Jaarlijks onderhoud graag", preferredDate: "", locale: "nl", website: "", startedAt: Date.now() - 10_000, ...over,
});
const submit = (body: object) => request(app).post("/api/public/service-requests").set("Origin", ORIGIN).send(body);

/** Admin-entered request (phone call); avoids the public form's rate limit. */
async function adminCreate(over: Record<string, unknown> = {}) {
  const r = await manager.send("post", "/api/admin/service-requests", { type: "MAINTENANCE", name: "Piet Puk", email: `piet${DOMAIN}`, issueDescription: "Telefonische aanvraag", street: "Dorpsstraat 1", postalCode: "1234 AB", city: "Almere", ...over });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

let manager: Awaited<ReturnType<typeof signIn>>;
let tech: Awaited<ReturnType<typeof signIn>>;

beforeAll(async () => {
  await cleanup();
  manager = await signIn(`mgr${DOMAIN}`, await adminUser(`mgr${DOMAIN}`));
  const techSecret = await adminUser(`tech${DOMAIN}`);
  tech = await signIn(`tech${DOMAIN}`, techSecret);
});
afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("public service request form", () => {
  it("creates a referenced request with the sender's details and an acknowledgement", async () => {
    memoryOutbox.length = 0;
    const r = await submit(form());
    expect(r.status).toBe(201);
    expect(r.body.reference).toMatch(/^SRV-\d{4}-\d{6}$/);
    const b = await submit(form({ type: "BREAKDOWN", issueDescription: "Apparaat geeft alarm en stopt" }));
    expect(b.body.reference).toMatch(/^BRK-/);
    const brk = await prisma.serviceRequest.findUniqueOrThrow({ where: { reference: b.body.reference } });
    expect(brk.priority).toBe("HIGH");
    expect(brk.preferredDate).toBeNull();
    expect(brk).toMatchObject({ contactName: "Piet Puk", contactEmail: `piet${DOMAIN}`, contactPhone: "06 1234 5678" });
    await processEmailQueue(50);
    const ack = memoryOutbox.find((m) => m.to === `piet${DOMAIN}` && m.vars.reference === r.body.reference);
    expect(ack?.templateKey).toBe("service.received");
    expect(ack?.subject).toContain(r.body.reference);
  });

  it("validates name, contact, address and a description of at most 2000 characters", async () => {
    const r = await submit(form({ name: "", phone: "", street: "", issueDescription: "x".repeat(2001) }));
    expect(r.status).toBe(400);
    const paths = r.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["name", "phone", "street", "issueDescription"]));
  });

  it("drops bot submissions silently", async () => {
    expect((await submit(form({ website: "x" }))).body.reference).toBeNull();
  });
});

describe("service workflow", () => {
  let id = "";

  beforeAll(async () => {
    const r = await submit(form({ serialNumber: "srv 0002" }));
    id = (await prisma.serviceRequest.findUniqueOrThrow({ where: { reference: r.body.reference } })).id;
  });

  it("shows the sender's details to the admin", async () => {
    const d = await manager.get(`/api/admin/service-requests/${id}`);
    expect(d.body.contact).toMatchObject({ name: "Piet Puk", email: `piet${DOMAIN}`, phone: "06 1234 5678" });
    expect(d.body.customer).toBeUndefined();
    const list = await manager.get(`/api/admin/service-requests?q=piet${DOMAIN}`);
    expect(list.body.items.length).toBeGreaterThanOrEqual(3);
  });

  it("logs a status change without e-mail unless asked", async () => {
    const tr = (to: string, extra: object = {}) => manager.send("post", `/api/admin/service-requests/${id}/transition`, { to, ...extra });
    expect((await tr("BOGUS")).status).toBe(400);
    expect((await tr("SUBMITTED")).status).toBe(400); // same status, no note
    memoryOutbox.length = 0;
    expect((await tr("UNDER_REVIEW", { note: "Bekijken met leverancier" })).status).toBe(200);
    expect((await prisma.serviceRequest.findUniqueOrThrow({ where: { id } })).respondedAt).toBeTruthy();
    await processEmailQueue(50);
    expect(memoryOutbox.some((m) => m.templateKey === "service.update")).toBe(false);
    const last = await prisma.serviceStatusHistory.findFirstOrThrow({ where: { serviceRequestId: id }, orderBy: { createdAt: "desc" } });
    expect(last).toMatchObject({ fromStatus: "SUBMITTED", toStatus: "UNDER_REVIEW", note: "Bekijken met leverancier", isInternal: true });
  });

  it("lets any admin pick any status, adds notes and shows the history", async () => {
    const tr = (to: string, extra: object = {}) => tech.send("post", `/api/admin/service-requests/${id}/transition`, { to, ...extra });
    memoryOutbox.length = 0;
    expect((await tr("SCHEDULED", { notifyCustomer: true, note: "Wij komen dinsdag." })).status).toBe(200);
    expect((await tr("SCHEDULED", { note: "Klant gebeld" })).status).toBe(200); // note only
    expect((await tr("IN_PROGRESS")).status).toBe(200);
    await processEmailQueue(50);
    expect(memoryOutbox.filter((m) => m.templateKey === "service.update" && m.to === `piet${DOMAIN}`)).toHaveLength(1);

    const detail = await manager.get(`/api/admin/service-requests/${id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.statuses).toEqual(["SUBMITTED", "UNDER_REVIEW", "SCHEDULED", "IN_PROGRESS", "COMPLETED", "CLOSED", "CANCELLED"]);
    expect(detail.body.statusHistory[0]).toMatchObject({ fromStatus: "SCHEDULED", toStatus: "IN_PROGRESS", notified: false });
    expect(detail.body.statusHistory.find((h: { note: string }) => h.note === "Wij komen dinsdag.")).toMatchObject({ notified: true });
    expect(detail.body.statusHistory.find((h: { note: string }) => h.note === "Klant gebeld")).toMatchObject({ fromStatus: "SCHEDULED", toStatus: "SCHEDULED" });
    expect(detail.body).not.toHaveProperty("appointments");
  });

  it("completes the request and e-mails the sender when asked", async () => {
    const tr = (to: string, extra: object = {}) => manager.send("post", `/api/admin/service-requests/${id}/transition`, { to, ...extra });
    memoryOutbox.length = 0;
    expect((await tr("COMPLETED", { notifyCustomer: true, note: "Uw apparaat is weer in orde." })).status).toBe(200);
    const sr = await prisma.serviceRequest.findUniqueOrThrow({ where: { id } });
    expect(sr.resolvedAt).toBeTruthy();
    await processEmailQueue(50);
    expect(memoryOutbox.find((m) => m.templateKey === "service.update")?.text).toContain("Uw apparaat is weer in orde.");
  });

  it("can be closed, cancelled and reopened", async () => {
    const other = await adminCreate({ type: "BREAKDOWN", issueDescription: "Geen zuurstof meer" });
    const tr = (to: string) => manager.send("post", `/api/admin/service-requests/${other}/transition`, { to });
    expect((await tr("CANCELLED")).status).toBe(200);
    expect((await tr("UNDER_REVIEW")).status).toBe(200);
    expect((await tr("CLOSED")).status).toBe(200);
    expect((await prisma.serviceRequest.findUniqueOrThrow({ where: { id: other } })).status).toBe("CLOSED");
  });
});
