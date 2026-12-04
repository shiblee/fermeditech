import request from "supertest";
import argon2 from "argon2";
import { expect } from "vitest";
import { generateSecret, generateSync } from "otplib";
import { createApp } from "../src/app.js";
import { prisma } from "../src/core/db.js";
import { encrypt } from "../src/core/crypto.js";

export const app = createApp();
export const ORIGIN = "http://localhost:3100";
export const PASSWORD = "Correct-horse-battery-9";

export async function staffUser(email: string, roleKey: string) {
  const secret = generateSecret();
  const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
  await prisma.user.deleteMany({ where: { email } });
  await prisma.user.create({
    data: {
      email, type: "STAFF", firstName: "Test", lastName: roleKey, passwordHash: await argon2.hash(PASSWORD),
      mfaSecretEnc: encrypt(secret), mfaEnabledAt: new Date(), roles: { create: { roleId: role.id } },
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
