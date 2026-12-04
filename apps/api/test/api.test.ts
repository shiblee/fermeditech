import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { generateSecret, generateSync } from "otplib";
import { createApp } from "../src/app.js";
import { prisma } from "../src/core/db.js";
import { encrypt } from "../src/core/crypto.js";

const app = createApp();
const ORIGIN = "http://localhost:3100";
const PASSWORD = "Correct-horse-battery-9";

/** A signed-in browser-like client: keeps cookies, sends Origin + CSRF. */
async function captcha() {
  const r = await request(app).get("/api/auth/captcha");
  const [a, b] = String(r.body.question).split("+").map((x: string) => Number(x.trim()));
  return { token: r.body.token as string, answer: String(a! + b!) };
}

async function signIn(email: string, secret?: string) {
  const agent = request.agent(app);
  const login = await agent.post("/api/auth/login").set("Origin", ORIGIN).send({ email, password: PASSWORD, captcha: await captcha() });
  expect(login.status).toBe(200);
  const csrf: string = login.body.csrf;
  if (secret) {
    const v = await agent.post("/api/auth/mfa/verify").set("Origin", ORIGIN).set("x-csrf-token", csrf).send({ code: generateSync({ secret }) });
    expect(v.status).toBe(200);
  }
  const send = (method: "post" | "put" | "delete", url: string, body?: unknown) =>
    agent[method](url).set("Origin", ORIGIN).set("x-csrf-token", csrf).send(body as object);
  return { agent, csrf, send, get: (url: string) => agent.get(url) };
}

async function staffUser(email: string, roleKey: string, withMfa = true) {
  const secret = generateSecret();
  const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
  await prisma.user.upsert({
    where: { email },
    create: {
      email, type: "STAFF", firstName: "Test", lastName: roleKey, passwordHash: await argon2.hash(PASSWORD),
      mfaSecretEnc: withMfa ? encrypt(secret) : null, mfaEnabledAt: withMfa ? new Date() : null,
      roles: { create: { roleId: role.id } },
    },
    update: {},
  });
  return secret;
}

const pageIdByNlSlug = async (slug: string) =>
  (await prisma.pageTranslation.findUniqueOrThrow({ where: { locale_slug: { locale: "nl", slug } } })).pageId;

let adminSecret = "";
beforeAll(async () => {
  // Reset the fixtures this suite creates or changes, so runs are repeatable.
  await prisma.user.deleteMany({ where: { email: { endsWith: "@test.local" }, NOT: { email: "admin@test.local" } } });
  const fit = await prisma.pageTranslation.findUniqueOrThrow({ where: { locale_slug: { locale: "nl", slug: "fit-to-fly" } } });
  await prisma.pageTranslation.update({ where: { id: fit.id }, data: { status: "IN_REVIEW", reviewedAt: null, reviewedBy: null } });
  const ond = await prisma.pageTranslation.findUniqueOrThrow({ where: { locale_slug: { locale: "nl", slug: "ondersteuning" } } });
  await prisma.pageTranslation.update({ where: { id: ond.id }, data: { status: "DRAFT" } });
  adminSecret = await staffUser("super@test.local", "super_admin");
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("authentication", () => {
  it("rejects wrong passwords and locks the account after 5 failures", async () => {
    await staffUser("lock@test.local", "content_editor");
    for (let i = 0; i < 5; i++) {
      const r = await request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email: "lock@test.local", password: "wrong-password-1" });
      expect(r.status).toBe(401);
    }
    const locked = await request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email: "lock@test.local", password: PASSWORD });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe("ACCOUNT_LOCKED");
  });

  it("does not reveal whether an e-mail address exists", async () => {
    const r = await request(app).post("/api/auth/login").set("Origin", ORIGIN).send({ email: "nobody@test.local", password: "x" });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rejects cross-origin state changes and missing CSRF tokens", async () => {
    const bad = await request(app).post("/api/auth/login").set("Origin", "https://evil.example").send({ email: "super@test.local", password: PASSWORD });
    expect(bad.status).toBe(403);
    const c = await signIn("super@test.local");
    const noCsrf = await c.agent.post("/api/auth/mfa/verify").set("Origin", ORIGIN).send({ code: "123456" });
    expect(noCsrf.body.error.code).toBe("CSRF");
  });

  it("blocks the admin API until MFA is set up and passed", async () => {
    await staffUser("nomfa@test.local", "content_editor", false);
    const c = await signIn("nomfa@test.local");
    expect((await c.get("/api/admin/dashboard")).body.error.code).toBe("MFA_SETUP_REQUIRED");
    const half = await signIn("super@test.local");
    expect((await half.get("/api/admin/dashboard")).body.error.code).toBe("MFA_REQUIRED");
    const full = await signIn("super@test.local", adminSecret);
    expect((await full.get("/api/admin/dashboard")).status).toBe(200);
  });
});

describe("authorization", () => {
  it("lets a translator edit drafts but not publish, manage users or settings", async () => {
    const secret = await staffUser("translator@test.local", "translator");
    const t = await signIn("translator@test.local", secret);
    const id = await pageIdByNlSlug("ondersteuning");
    expect((await t.send("post", `/api/admin/pages/${id}/translations/nl/transition`, { to: "PUBLISHED" })).status).toBe(403);
    expect((await t.get("/api/admin/users")).status).toBe(403);
    expect((await t.send("put", "/api/admin/settings/features", {})).status).toBe(403);
    const save = await t.send("put", `/api/admin/pages/${id}/translations/nl`, {
      title: "Ondersteuning", slug: "ondersteuning", summary: "", seo: {}, sections: [{ type: "richText", data: { title: "", html: "<p>Concept</p>" } }],
    });
    expect(save.status).toBe(200);
  });

  it("stages edits of live content by users without publish permission instead of publishing them", async () => {
    const secret = await staffUser("editor@test.local", "content_editor");
    const e = await signIn("editor@test.local", secret);
    const id = await pageIdByNlSlug("contact");
    const before = await prisma.pageTranslation.findFirstOrThrow({ where: { pageId: id, locale: "nl" } });
    const r = await e.send("put", `/api/admin/pages/${id}/translations/nl`, { title: "X", slug: "contact", summary: "", seo: {}, sections: [] });
    expect(r.status).toBe(200);
    expect(r.body.staged).toBe(true);
    const after = await prisma.pageTranslation.findFirstOrThrow({ where: { pageId: id, locale: "nl" } });
    expect(after.title).toBe(before.title); // live content unchanged
    expect((await e.send("post", `/api/admin/pages/${id}/translations/nl/draft/publish`)).status).toBe(403);
    expect((await e.send("delete", `/api/admin/pages/${id}/translations/nl/draft`)).status).toBe(204);
  });
});

describe("multilingual content", () => {
  it("saving the Dutch version leaves the English version byte-identical", async () => {
    const a = await signIn("super@test.local", adminSecret);
    const id = await pageIdByNlSlug("diensten/trainingen");
    const snapshotEn = async () =>
      JSON.stringify(await prisma.pageTranslation.findUnique({ where: { pageId_locale: { pageId: id, locale: "en" } }, include: { sections: { orderBy: { sortOrder: "asc" } } } }));
    const before = await snapshotEn();
    const r = await a.send("put", `/api/admin/pages/${id}/translations/nl`, {
      title: "Trainingen (gewijzigd)", slug: "diensten/trainingen", summary: "Nieuw", seo: { title: "T", description: "D" },
      sections: [{ type: "richText", data: { title: "", html: "<p>Nieuw</p>" } }],
    });
    expect(r.status).toBe(200);
    expect(await snapshotEn()).toBe(before);
  });

  it("never serves a page under a language in which it is not published", async () => {
    const r = await request(app).get("/api/public/page").query({ locale: "en", slug: "vakantielevering" });
    expect(r.status).toBe(404);
    expect(r.body.availableIn).toEqual([{ locale: "nl", path: "/nl/vakantielevering", title: "Vakantielevering" }]);
    const legal = await request(app).get("/api/public/page").query({ locale: "nl", slug: "privacybeleid" });
    expect(legal.status).toBe(404);
  });

  it("hides menu items whose page is not live", async () => {
    const r = await request(app).get("/api/public/site").query({ locale: "nl" });
    const labels = JSON.stringify(r.body.menus);
    expect(labels).toContain("Vakantielevering");
    expect(labels).not.toContain("Over ons");
    expect(labels).not.toContain("Privacybeleid");
  });

  it("rejects a slug already used by another page in the same language", async () => {
    const a = await signIn("super@test.local", adminSecret);
    const id = await pageIdByNlSlug("ondersteuning");
    const r = await a.send("put", `/api/admin/pages/${id}/translations/nl`, { title: "X", slug: "contact", summary: "", seo: {}, sections: [] });
    expect(r.status).toBe(409);
  });
});

describe("medical/legal review gate", () => {
  it("requires approval after the last change before publishing", async () => {
    const a = await signIn("super@test.local", adminSecret);
    const id = await pageIdByNlSlug("fit-to-fly");
    const blocked = await a.send("post", `/api/admin/pages/${id}/translations/nl/transition`, { to: "PUBLISHED" });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("REVIEW_REQUIRED");
    expect((await a.send("post", `/api/admin/pages/${id}/translations/nl/approve`)).status).toBe(200);
    expect((await a.send("post", `/api/admin/pages/${id}/translations/nl/transition`, { to: "PUBLISHED" })).status).toBe(200);
    expect((await request(app).get("/api/public/page").query({ locale: "nl", slug: "fit-to-fly" })).status).toBe(200);
  });
});

describe("content safety", () => {
  it("strips scripts, event handlers and javascript: links from rich text", async () => {
    const a = await signIn("super@test.local", adminSecret);
    const id = await pageIdByNlSlug("ondersteuning");
    const html = `<p onclick="x()">Hi<script>alert(1)</script><img src="https://evil.example/x.png" onerror="alert(1)"><a href="javascript:alert(1)">bad</a><a href="https://example.org">ok</a></p>`;
    const r = await a.send("put", `/api/admin/pages/${id}/translations/nl`, { title: "Ondersteuning", slug: "ondersteuning", summary: "", seo: {}, sections: [{ type: "richText", data: { title: "", html } }] });
    expect(r.status).toBe(200);
    const stored = JSON.stringify((await prisma.pageSection.findFirstOrThrow({ where: { pageTranslation: { pageId: id, locale: "nl" } } })).data);
    expect(stored).not.toMatch(/script|onclick|onerror|javascript:|evil\.example/);
    expect(stored).toContain('rel=\\"noopener noreferrer\\"');
  });

  it("rejects inaccessible brand colours", async () => {
    const a = await signIn("super@test.local", adminSecret);
    const r = await a.send("put", "/api/admin/settings/branding.colors", { primary: "#7FB3F0", navy: "#0A2A3F", tech: "#2890BA", accent: "#D6323B" });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain("contrast");
  });
});

describe("versions", () => {
  it("restores an earlier version (including seeded versions without a summary)", async () => {
    const a = await signIn("super@test.local", adminSecret);
    const id = await pageIdByNlSlug("diensten/advies-op-maat");
    const r = await a.send("post", `/api/admin/pages/${id}/translations/nl/versions/1/restore`);
    expect(r.status).toBe(200);
    expect(r.body.version).toBeGreaterThan(1);
  });
});
