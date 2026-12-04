// Contact form: one name field, and an acknowledgement e-mail to the sender (separate file: own rate limit).
import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { app, ORIGIN } from "./helpers.js";

const email = "anna-ack@example.test";
const form = (over: object = {}) => ({
  type: "CONTACT", locale: "en", source: "/en/contact", privacyAck: true, website: "", startedAt: Date.now() - 10_000,
  name: "Anna de Boer", email, phone: "", subject: "Question about maintenance", message: "When can you come by?", ...over,
});
const submit = (body: object) => request(app).post("/api/public/inquiries").set("Origin", ORIGIN).send(body);

afterAll(async () => {
  const c = await prisma.customer.findUnique({ where: { email } });
  if (c) { await prisma.inquiry.deleteMany({ where: { customerId: c.id } }); await prisma.customer.delete({ where: { id: c.id } }); }
  await prisma.emailLog.deleteMany({ where: { recipient: email } });
});

describe("contact form acknowledgement", () => {
  it("stores the single name and e-mails the sender, without repeating the message", async () => {
    await prisma.emailLog.deleteMany({ where: { recipient: email } });
    const r = await submit(form());
    expect(r.status).toBe(201);
    expect((await prisma.customer.findUniqueOrThrow({ where: { email } })).name).toBe("Anna de Boer");
    const mail = await prisma.emailLog.findMany({ where: { recipient: email, templateKey: "inquiry.received" } });
    expect(mail).toHaveLength(1);
    expect(mail[0]!.locale).toBe("en");
    expect(mail[0]!.payload).toMatchObject({ name: "Anna de Boer", reference: r.body.reference, subject: "Question about maintenance" });
    expect(JSON.stringify(mail[0]!.payload)).not.toContain("When can you come by");
  });

  it("allows messages up to 2000 characters", async () => {
    expect((await submit(form({ message: "x".repeat(2001) }))).status).toBe(400);
    expect((await submit(form({ message: "x".repeat(2000), subject: "Long" }))).status).toBe(201);
  });

  it("sends nothing for spam", async () => {
    const before = await prisma.emailLog.count({ where: { recipient: email } });
    await submit(form({ website: "http://spam" }));
    expect(await prisma.emailLog.count({ where: { recipient: email } })).toBe(before);
  });
});
