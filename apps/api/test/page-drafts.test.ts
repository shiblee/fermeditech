// Phase 6f: staged edits of live pages and scheduled publication.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { prisma } from "../src/core/db.js";
import { publishScheduled } from "../src/modules/pages/scheduler.js";
import { app, signIn, staffUser } from "./helpers.js";

const DOMAIN = "@drafts-test.local";
let editor: Awaited<ReturnType<typeof signIn>>;
let publisher: Awaited<ReturnType<typeof signIn>>;
let reviewer: Awaited<ReturnType<typeof signIn>>;

const content = (title: string, slug: string, html = "<p>Inhoud</p>") => ({ title, slug, seo: {}, sections: [{ type: "richText", data: { title: "", html } }] });
const live = (slug: string) => request(app).get(`/api/public/page?locale=nl&slug=${slug}`);

beforeAll(async () => {
  await prisma.page.deleteMany({ where: { translations: { some: { slug: { startsWith: "test-draft" } } } } });
  editor = await signIn(`ed${DOMAIN}`, await staffUser(`ed${DOMAIN}`, "content_editor"));
  publisher = await signIn(`pub${DOMAIN}`, await staffUser(`pub${DOMAIN}`, "website_admin"));
  reviewer = await signIn(`rev${DOMAIN}`, await staffUser(`rev${DOMAIN}`, "medical_reviewer"));
});
afterAll(async () => {
  await prisma.redirect.deleteMany({ where: { fromPath: { startsWith: "/nl/test-draft" } } });
  await prisma.page.deleteMany({ where: { translations: { some: { slug: { startsWith: "test-draft" } } } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.$disconnect();
});

async function livePage(template = "default", slug = "test-draft-a") {
  const c = await publisher.send("post", "/api/admin/pages", { template, locale: "nl", title: "Origineel", slug });
  await publisher.send("put", `/api/admin/pages/${c.body.id}/translations/nl`, content("Origineel", slug));
  if (template !== "default") await reviewer.send("post", `/api/admin/pages/${c.body.id}/translations/nl/approve`);
  expect((await publisher.send("post", `/api/admin/pages/${c.body.id}/translations/nl/transition`, { to: "PUBLISHED" })).status).toBe(200);
  return c.body.id as string;
}

describe("staged edits", () => {
  it("keep the live page unchanged until a publisher publishes the draft", async () => {
    const id = await livePage();
    const save = await editor.send("put", `/api/admin/pages/${id}/translations/nl`, content("Nieuwe titel", "test-draft-b", "<p>Nieuwe inhoud</p>"));
    expect(save.status).toBe(200);
    expect(save.body.staged).toBe(true);
    expect((await live("test-draft-a")).body.page.title).toBe("Origineel");
    const admin = await editor.get(`/api/admin/pages/${id}`);
    expect(admin.body.translations.nl.title).toBe("Nieuwe titel"); // the editor sees the draft
    expect(admin.body.translations.nl.draft.liveTitle).toBe("Origineel");

    expect((await editor.send("post", `/api/admin/pages/${id}/translations/nl/draft/publish`)).status).toBe(403);
    const pub = await publisher.send("post", `/api/admin/pages/${id}/translations/nl/draft/publish`);
    expect(pub.status).toBe(200);
    expect((await live("test-draft-b")).body.page.title).toBe("Nieuwe titel");
    expect((await prisma.redirect.findUniqueOrThrow({ where: { fromPath: "/nl/test-draft-a" } })).toPath).toBe("/nl/test-draft-b");
    expect((await prisma.pageTranslation.findFirstOrThrow({ where: { pageId: id } })).draft).toBeNull();
  });

  it("can be discarded, and are kept when the page goes offline", async () => {
    const id = await livePage("default", "test-draft-c");
    await editor.send("put", `/api/admin/pages/${id}/translations/nl`, content("Weg ermee", "test-draft-c"));
    expect((await editor.send("delete", `/api/admin/pages/${id}/translations/nl/draft`)).status).toBe(204);
    expect((await editor.get(`/api/admin/pages/${id}`)).body.translations.nl.title).toBe("Origineel");
    await editor.send("put", `/api/admin/pages/${id}/translations/nl`, content("Bewaren", "test-draft-c"));
    expect((await publisher.send("post", `/api/admin/pages/${id}/translations/nl/transition`, { to: "DRAFT" })).status).toBe(200);
    const t = await prisma.pageTranslation.findFirstOrThrow({ where: { pageId: id } });
    expect(t.title).toBe("Bewaren");
    expect(t.draft).toBeNull();
  });

  it("need a new review on medical pages", async () => {
    const id = await livePage("medical", "test-draft-med");
    await editor.send("put", `/api/admin/pages/${id}/translations/nl`, content("Medisch aangepast", "test-draft-med"));
    const blocked = await publisher.send("post", `/api/admin/pages/${id}/translations/nl/draft/publish`);
    expect(blocked.status).toBe(409);
    await reviewer.send("post", `/api/admin/pages/${id}/translations/nl/approve`);
    expect((await publisher.send("post", `/api/admin/pages/${id}/translations/nl/draft/publish`)).status).toBe(200);
  });
});

describe("scheduled publication", () => {
  it("publishes due versions", async () => {
    const c = await publisher.send("post", "/api/admin/pages", { template: "default", locale: "nl", title: "Gepland", slug: "test-draft-sched" });
    await publisher.send("put", `/api/admin/pages/${c.body.id}/translations/nl`, content("Gepland", "test-draft-sched"));
    await prisma.pageTranslation.updateMany({ where: { pageId: c.body.id }, data: { status: "SCHEDULED", publishAt: new Date(Date.now() - 1000) } });
    const r = await publishScheduled();
    expect(r.pages).toBeGreaterThanOrEqual(1);
    expect((await prisma.pageTranslation.findFirstOrThrow({ where: { pageId: c.body.id } })).status).toBe("PUBLISHED");
  });
});
