import request from "supertest";
import argon2 from "argon2";
import { expect } from "vitest";
import { generateSecret, generateSync } from "otplib";
import { createApp } from "../src/app.js";
import { prisma } from "../src/core/db.js";
import { encrypt } from "../src/core/crypto.js";

/**
 * The API under test: the Node.js app in-process, or with API_TARGET_URL a running server (the Laravel version in
 * apps/backend, see test/contract.sh), so the same tests check that both behave the same.
 */
export const app = process.env.API_TARGET_URL ?? createApp();
export const ORIGIN = "http://localhost:3100";
export const PASSWORD = "Correct-horse-battery-9";

/** Creates an admin account (every admin has full access) with two-factor sign-in enrolled. */
export async function adminUser(email: string) {
  const secret = generateSecret();
  await prisma.user.deleteMany({ where: { email } });
  await prisma.user.create({
    data: {
      email, type: "ADMIN", name: "Test Admin", passwordHash: await argon2.hash(PASSWORD),
      mfaSecretEnc: encrypt(secret), mfaEnabledAt: new Date(),
    },
  });
  return secret;
}

/** Fetches and solves the sign-in sum ("4 + 7"), as the admin login page does. */
export async function solveCaptcha(agent: ReturnType<typeof request.agent> | ReturnType<typeof request> = request(app)) {
  const r = await (agent as ReturnType<typeof request.agent>).get("/api/auth/captcha");
  const [a, b] = String(r.body.question).split("+").map((x: string) => Number(x.trim()));
  return { token: r.body.token as string, answer: String(a! + b!) };
}

export async function signIn(email: string, secret: string) {
  const agent = request.agent(app);
  const login = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD, captcha: await solveCaptcha(agent) });
  expect(login.status).toBe(200);
  const csrf: string = login.body.csrf;
  const v = await agent.post("/api/auth/mfa/verify").set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ code: generateSync({ secret }) });
  expect(v.status).toBe(200);
  const send = (method: "post" | "put" | "delete", url: string, body?: unknown) =>
    agent[method](url).set("Origin", ORIGIN).set("x-csrf-token", csrf).send(body as object);
  return { agent, send, get: (url: string) => agent.get(url) };
}
