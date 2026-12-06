// Admin sign-in: arithmetic captcha, and two-factor authentication off by default (ADMIN_MFA_REQUIRED).
import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { env } from "../src/core/env.js";
import { app, ORIGIN, PASSWORD, solveCaptcha, adminUser } from "./helpers.js";

const email = "captcha-admin@test.local";
const login = (body: object) => request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD, ...body });

afterAll(async () => {
  env.ADMIN_MFA_REQUIRED = "true";
  await prisma.session.deleteMany({ where: { user: { email } } });
  await prisma.user.deleteMany({ where: { email } });
});

describe("admin sign-in captcha", () => {
  it("asks a small sum and never reveals the answer", async () => {
    const r = await request(app).get("/api/auth/captcha");
    expect(r.body.question).toMatch(/^\d \+ \d$/);
    const [a, b] = r.body.question.split(" + ").map(Number);
    expect(r.body.token.split(".")).not.toContain(String(a + b)); // nonce, expiry and HMAC only: never the answer itself
  });

  it("refuses admins without a correct captcha, with the same answer as a wrong password", async () => {
    await adminUser(email);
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

  // Switches a setting inside the Node.js process: not applicable to a separate server (contract run).
  it.skipIf(Boolean(process.env.API_TARGET_URL))("does not ask two-factor authentication when ADMIN_MFA_REQUIRED is off", async () => {
    env.ADMIN_MFA_REQUIRED = "false";
    await prisma.user.update({ where: { email }, data: { failedLoginCount: 0, lockedUntil: null } });
    const agent = request.agent(app);
    const r = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD, captcha: await solveCaptcha() });
    expect(r.body.mfa).toBe("NOT_REQUIRED");
    expect((await agent.get("/api/admin/dashboard")).status).not.toBe(403);
  });
});
