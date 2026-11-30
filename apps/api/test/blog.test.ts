// Phase 6a: blog / knowledge centre — medical review gate, independent languages, public visibility, sitemap.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { app, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@blog-test.local";
const BODY = "<p>" + "Zuurstof veilig gebruiken thuis vraagt aandacht voor ventilatie en brandveiligheid. ".repeat(4) + "</p>";
let editor: Awaited<ReturnType<typeof signIn>>;
let admin: Awaited<ReturnType<typeof signIn>>;
let reviewer: Awaited<ReturnType<typeof signIn>>;
let savedFeatures: unknown;
let id = "";

beforeAll(async () => {
  await prisma.blogPost.deleteMany({ where: { translations: { some: { slug: { startsWith: "testartikel" } } } } });
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
  editor = await signIn(`ed${DOMAIN}`, await staffUser(`ed${DOMAIN}`, "content_editor"));
  admin = await signIn(`wa${DOMAIN}`, await staffUser(`wa${DOMAIN}`, "website_admin"));
  reviewer = await signIn(`mr${DOMAIN}`, await staffUser(`mr${DOMAIN}`, "medical_reviewer"));
});
afterAll(async () => {
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await prisma.blogPost.deleteMany({ where: { translations: { some: { slug: { startsWith: "testartikel" } } } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.$disconnect();
});

const save = (who: typeof editor, locale: string, over: object = {}) => who.send("put", `/api/admin/blog/${id}/translations/${locale}`, { title: "Testartikel zuurstof thuis", body: BODY, excerpt: "Tips", sources: [{ title: "Richtlijn zuurstoftherapie", url: "https://example.org/richtlijn" }], seo: {}, ...over });
const move = (who: typeof editor, locale: string, to: string) => who.send("post", `/api/admin/blog/${id}/translations/${locale}/transition`, { to });

describe("medical review", () => {
  it("blocks publication until a reviewer approves the latest content", async () => {
    const c = await editor.send("post", "/api/admin/blog", { title: "Testartikel zuurstof thuis", categoryKey: "KNOWLEDGE", requiresMedicalReview: true });
    expect(c.status).toBe(201);
    id = c.body.id;
    expect((await save(editor, "nl", { body: "<p>Hallo <script>alert(1)</script></p>" })).status).toBe(200);
    const stored = await prisma.blogTranslation.findFirstOrThrow({ where: { postId: id, locale: "nl" } });
    expect(stored.body).not.toContain("<script");
    expect((await save(editor, "nl")).status).toBe(200);
    expect((await move(editor, "nl", "PUBLISHED")).status).toBe(403); // editors cannot publish
    const blocked = await move(admin, "nl", "PUBLISHED");
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("REVIEW_REQUIRED");
    expect((await editor.send("post", `/api/admin/blog/${id}/translations/nl/approve`)).status).toBe(403);
    expect((await reviewer.send("post", `/api/admin/blog/${id}/translations/nl/approve`)).status).toBe(200);
    // A change after approval makes the review stale again.
    await save(editor, "nl", { title: "Testartikel zuurstof thuis (bijgewerkt)" });
    expect((await move(admin, "nl", "PUBLISHED")).status).toBe(409);
    await reviewer.send("post", `/api/admin/blog/${id}/translations/nl/approve`);
    expect((await move(admin, "nl", "PUBLISHED")).status).toBe(200);
  });

  it("does not let live medical content change without a new review", async () => {
    const r = await save(admin, "nl", { body: BODY + "<p>Nieuwe alinea</p>" });
    expect(r.status).toBe(409);
    expect((await save(admin, "nl", { title: "Testartikel zuurstof thuis (bijgewerkt)", seo: { title: "Zuurstof thuis" } })).status).toBe(200); // SEO only: allowed
  });
});

describe("public knowledge centre", () => {
  it("shows live articles only when the blog is switched on, per language", async () => {
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), blog: false } } });
    expect((await request(app).get("/api/public/blog?locale=nl")).body.enabled).toBe(false);
    expect((await request(app).get("/api/public/blog/testartikel-zuurstof-thuis-bijgewerkt?locale=nl")).status).toBe(404);
    await prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), blog: true } } });

    await save(editor, "en", { title: "Testartikel oxygen at home" }); // English draft only
    const list = await request(app).get("/api/public/blog?locale=nl");
    expect(list.body.items.map((x: { slug: string }) => x.slug)).toContain("testartikel-zuurstof-thuis-bijgewerkt");
    expect((await request(app).get("/api/public/blog?locale=en")).body.items.map((x: { slug: string }) => x.slug)).not.toContain("testartikel-oxygen-at-home");
    const detail = await request(app).get("/api/public/blog/testartikel-zuurstof-thuis-bijgewerkt?locale=nl");
    expect(detail.body.medicalReview?.by).toBe("Test medical_reviewer");
    expect(detail.body.alternates).toHaveLength(1);
    expect(detail.body.readingMinutes).toBeGreaterThanOrEqual(1);
    const sitemap = await request(app).get("/api/public/sitemap");
    expect(sitemap.body.entries.map((e: { path: string }) => e.path)).toContain("/nl/kennisbank/testartikel-zuurstof-thuis-bijgewerkt");
  });
});
