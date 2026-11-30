// Phase 5e: training — capacity and waiting list (also under concurrency), attendance, certificates, verification, portal.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { prisma } from "../src/core/db.js";
import { app, ORIGIN, PASSWORD, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@training-test.local";
let coord: Awaited<ReturnType<typeof signIn>>;
let savedFeatures: unknown;
let courseId = "";
let sessionId = "";

async function cleanup() {
  const customers = await prisma.customer.findMany({ where: { email: { endsWith: DOMAIN } }, select: { id: true } });
  const ids = customers.map((c) => c.id);
  await prisma.trainingCertificate.deleteMany({ where: { participant: { booking: { customerId: { in: ids } } } } });
  await prisma.trainingBooking.deleteMany({ where: { customerId: { in: ids } } });
  const courses = await prisma.trainingTranslation.findMany({ where: { slug: { startsWith: "testtraining" } }, select: { courseId: true } });
  await prisma.trainingSession.deleteMany({ where: { courseId: { in: courses.map((c) => c.courseId) } } });
  await prisma.trainingCourse.deleteMany({ where: { id: { in: courses.map((c) => c.courseId) } } });
  await prisma.trainer.deleteMany({ where: { name: "Test Trainer" } });
  await prisma.customer.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
}

const book = (over: Record<string, unknown> = {}) => request(app).post("/api/public/training/bookings").set("Origin", ORIGIN).send({
  sessionId, participants: [{ name: "Deelnemer Een", email: "", role: "Verpleegkundige" }, { name: "Deelnemer Twee", email: "", role: "" }],
  organization: "Zorg BV", firstName: "Tina", lastName: "Trainer", email: `tina${DOMAIN}`, phone: "0612345678", notes: "", locale: "nl", privacyAck: true, website: "", startedAt: Date.now() - 10_000, ...over,
});
const tr = (id: string, to: string, extra: object = {}) => coord.send("post", `/api/admin/training/bookings/${id}/transition`, { to, notifyCustomer: false, ...extra });
const bookingId = async (reference: string) => (await prisma.trainingBooking.findUniqueOrThrow({ where: { reference } })).id;

beforeAll(async () => {
  await cleanup();
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
  coord = await signIn(`coord${DOMAIN}`, await staffUser(`coord${DOMAIN}`, "training_coordinator"));
  const c = await coord.send("post", "/api/admin/training/courses", {
    category: "Zuurstof", format: "CLASSROOM", durationMins: 180, priceCents: 14_500, certificateValidityMonths: 24, onSiteAvailable: true, isPublished: true,
    translations: [{ locale: "nl", title: "Testtraining zuurstofconcentrator", description: "Veilig werken met zuurstofconcentratoren.", objectives: ["Bediening", "Storingen herkennen"] }],
  });
  expect(c.status).toBe(201);
  courseId = c.body.id;
  const start = new Date(Date.now() + 10 * 86_400_000);
  const s = await coord.send("post", "/api/admin/training/sessions", { courseId, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3 * 3600_000).toISOString(), location: "Almere", capacity: 3 });
  expect(s.status).toBe(201);
  sessionId = s.body.id;
});
afterAll(async () => {
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await cleanup();
  await prisma.$disconnect();
});

describe("public booking", () => {
  it("is refused while the feature is off", async () => {
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), trainingBookings: false } } });
    expect((await book()).status).toBe(403);
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), trainingBookings: true } } });
  });

  it("confirms while seats last and waitlists the rest, also for simultaneous bookings", async () => {
    const a = await book();
    expect(a.body.status).toBe("CONFIRMED");
    const b = await book();
    expect(b.body.status).toBe("WAITLISTED"); // 2 + 2 > 3
    const one = (n: string) => book({ participants: [{ name: n, email: "", role: "" }] });
    const [c, d] = await Promise.all([one("Snel Een"), one("Snel Twee")]);
    expect([c.body.status, d.body.status].sort()).toEqual(["CONFIRMED", "WAITLISTED"]); // exactly one gets the last seat
    const catalogue = await request(app).get("/api/public/training/courses?locale=nl");
    const session = catalogue.body.items.find((x: { id: string }) => x.id === courseId).sessions[0];
    expect(session.seatsLeft).toBe(0);
  });

  it("only confirms a waitlisted booking when seats are free", async () => {
    const waitlisted = await prisma.trainingBooking.findFirstOrThrow({ where: { sessionId, status: "WAITLISTED", participants: { some: { name: "Deelnemer Een" } } } });
    expect((await tr(waitlisted.id, "CONFIRMED")).status).toBe(409);
    const first = await prisma.trainingBooking.findFirstOrThrow({ where: { sessionId, status: "CONFIRMED", participants: { some: { name: "Deelnemer Een" } } } });
    expect((await tr(first.id, "CANCELLED")).status).toBe(200);
    expect((await tr(waitlisted.id, "CONFIRMED")).status).toBe(200);
  });
});

describe("attendance and certificates", () => {
  let participantId = "";
  let token = "";

  it("records results only after the session and requires a pass for a certificate", async () => {
    const future = await prisma.participant.findFirstOrThrow({ where: { booking: { sessionId, status: "CONFIRMED" } } });
    expect((await coord.send("put", `/api/admin/training/participants/${future.id}`, { attended: true, passed: true })).status).toBe(409); // not started yet

    const start = new Date(Date.now() - 2 * 86_400_000);
    const past = await coord.send("post", "/api/admin/training/sessions", { courseId, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3 * 3600_000).toISOString(), location: "Almere", capacity: 10 });
    const customer = await prisma.customer.findUniqueOrThrow({ where: { email: `tina${DOMAIN}` } });
    const booking = await prisma.trainingBooking.create({ data: { reference: `TRN-T-${Date.now()}`, customerId: customer.id, sessionId: past.body.id, courseId, status: "CONFIRMED", participants: { create: [{ name: "Anna Afgerond" }] } }, include: { participants: true } });
    participantId = booking.participants[0]!.id;

    expect((await coord.send("post", `/api/admin/training/participants/${participantId}/certificate`)).status).toBe(409); // no result yet
    expect((await coord.send("put", `/api/admin/training/participants/${participantId}`, { attended: false, passed: true })).status).toBe(400);
    expect((await coord.send("put", `/api/admin/training/participants/${participantId}`, { attended: true, passed: true, result: "Praktijktoets goed" })).status).toBe(200);
    const cert = await coord.send("post", `/api/admin/training/participants/${participantId}/certificate`);
    expect(cert.status).toBe(201);
    expect(cert.body.number).toMatch(/^FMT-\d{4}-\d{5}$/);
    token = new URL(cert.body.verifyUrl).pathname.split("/").pop()!;
    expect((await coord.send("post", `/api/admin/training/participants/${participantId}/certificate`)).status).toBe(409); // once
    expect((await coord.send("post", `/api/admin/training/sessions/${past.body.id}/status`, { status: "COMPLETED" })).status).toBe(200);
    expect((await prisma.trainingBooking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("COMPLETED");
  });

  it("can be verified publicly and revoked", async () => {
    const v = await request(app).get(`/api/public/training/certificates/${token}`);
    expect(v.body).toMatchObject({ name: "Anna Afgerond", status: "VALID", course: "Testtraining zuurstofconcentrator" });
    expect(new Date(v.body.validUntil).getFullYear()).toBe(new Date().getFullYear() + 2);
    const certId = (await prisma.trainingCertificate.findUniqueOrThrow({ where: { verifyToken: token } })).id;
    expect((await coord.send("post", `/api/admin/training/certificates/${certId}/revoke`, { reason: "Uitgegeven aan verkeerde persoon" })).status).toBe(200);
    expect((await request(app).get(`/api/public/training/certificates/${token}`)).body.status).toBe("REVOKED");
    // A correction: the certificate can be re-issued after revocation.
    expect((await coord.send("post", `/api/admin/training/participants/${participantId}/certificate`)).status).toBe(201);
  });

  it("gives the booker their bookings and certificate PDFs in the portal", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { key: "customer" } });
    const user = await prisma.user.create({ data: { email: `tina${DOMAIN}`, type: "CUSTOMER", firstName: "Tina", lastName: "Trainer", passwordHash: await argon2.hash(PASSWORD), emailVerifiedAt: new Date(), roles: { create: { roleId: role.id } } } });
    await prisma.customer.update({ where: { email: `tina${DOMAIN}` }, data: { userId: user.id } });
    const agent = request.agent(app);
    await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email: `tina${DOMAIN}`, password: PASSWORD });
    const list = await agent.get("/api/portal/training");
    const withCert = list.body.items.flatMap((b: { participants: { certificate: { id: string } | null }[] }) => b.participants).find((p: { certificate: unknown }) => p.certificate);
    expect(withCert).toBeTruthy();
    const pdf = await agent.get(`/api/portal/training/certificates/${withCert.certificate.id}`).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on("data", (d: Buffer) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
  });
});
