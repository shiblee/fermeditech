// Staff sign-in: arithmetic captcha, and two-factor authentication off by default (STAFF_MFA_REQUIRED).
import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { env } from "../src/core/env.js";
import { app, ORIGIN, PASSWORD, solveCaptcha, staffUser } from "./helpers.js";

const email = "captcha-staff@test.local";
const login = (body: object) => request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD, ...body });

afterAll(async () => {
  env.STAFF_MFA_REQUIRED = "true";
  await prisma.session.deleteMany({ where: { user: { email } } });
  await prisma.user.deleteMany({ where: { email } });
});

describe("staff sign-in captcha", () => {
  it("asks a small sum and never reveals the answer", async () => {
    const r = await request(app).get("/api/auth/captcha");
    expect(r.body.question).toMatch(/^\d \+ \d$/);
    const [a, b] = r.body.question.split(" + ").map(Number);
    expect(r.body.token).not.toContain(`${a + b}.`);
  });

  it("refuses staff without a correct captcha, with the same answer as a wrong password", async () => {
    await staffUser(email, "auditor");
    const missing = await login({});
    const wrongPassword = await login({ password: "wrong-password-1", captcha: await solveCaptcha() });
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe(wrongPassword.body.error.code);
    const c = await solveCaptcha();
    const wrong = await login({ captcha: { token: c.token, answer: String(Number(c.answer) + 1) } });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe("CAPTCHA_INVALID");
    await prisma.user.update({ where: { email }, data: { failedLoginCount: 0, lockedUntil: null } });
  });

  it("accepts a correct answer once", async () => {
    const c = await solveCaptcha();
    expect((await login({ captcha: c })).status).toBe(200);
    expect((await login({ captcha: c })).body.error.code).toBe("CAPTCHA_INVALID");
  });

  it("does not ask two-factor authentication when STAFF_MFA_REQUIRED is off", async () => {
    env.STAFF_MFA_REQUIRED = "false";
    await prisma.user.update({ where: { email }, data: { failedLoginCount: 0, lockedUntil: null } });
    const agent = request.agent(app);
    const r = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD, captcha: await solveCaptcha() });
    expect(r.body.mfa).toBe("NOT_REQUIRED");
    expect((await agent.get("/api/admin/dashboard")).status).not.toBe(403);
  });
});
