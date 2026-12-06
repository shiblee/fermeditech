// Phase 6g: optional AI translation drafts — off by default, drafts only, links and ids untouched.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/core/db.js";
import { extractStrings, setTranslator } from "../src/modules/ai/translate.js";
import { signIn, adminUser } from "./helpers.js";

const DOMAIN = "@ai-test.local";
let admin: Awaited<ReturnType<typeof signIn>>;
let savedFeatures: unknown;
const setAi = (on: boolean) => prisma.setting.update({ where: { key: "features" }, data: { value: { ...(savedFeatures as object), aiAssistance: on } } });

beforeAll(async () => {
  await prisma.page.deleteMany({ where: { translations: { some: { slug: { startsWith: "test-ai" } } } } });
  savedFeatures = (await prisma.setting.findUniqueOrThrow({ where: { key: "features" } })).value;
  admin = await signIn(`wa${DOMAIN}`, await adminUser(`wa${DOMAIN}`));
});
afterAll(async () => {
  setTranslator(null);
  await prisma.setting.update({ where: { key: "features" }, data: { value: savedFeatures as object } });
  await prisma.page.deleteMany({ where: { translations: { some: { OR: [{ slug: { startsWith: "test-ai" } }, { title: { startsWith: "[EN]" } }] } } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
  await prisma.$disconnect();
});

// Tests marked skipIf use a fake translator inside the Node.js process: not applicable to the contract run.
describe("string extraction", () => {
  it("sends only human-readable text, never links, images or settings", () => {
    const items = extractStrings({ title: "Onderhoud", sections: [{ type: "cta", data: { title: "Bel ons", primary: { label: "Contact", href: "/nl/contact" }, image: "/media/x.webp", tone: "primary" } }], seo: { robots: "index,follow" } });
    expect(items.map((i) => i.text).sort()).toEqual(["Bel ons", "Contact", "Onderhoud"]);
  });
});

describe("AI translation drafts", () => {
  let id = "";
  it("are unavailable unless switched on and configured", async () => {
    const c = await admin.send("post", "/api/admin/pages", { template: "default", locale: "nl", title: "Test AI pagina", slug: "test-ai-pagina" });
    id = c.body.id;
    await admin.send("put", `/api/admin/pages/${id}/translations/nl`, { title: "Test AI pagina", slug: "test-ai-pagina", summary: "Korte uitleg", seo: { title: "Onderhoud aan huis" }, sections: [{ type: "cta", data: { title: "Bel ons", text: "Wij helpen u graag.", primary: { label: "Contact", href: "/nl/contact" }, secondary: null, tone: "primary" } }] });
    await setAi(false);
    expect((await admin.send("post", `/api/admin/pages/${id}/translations/en/ai-translate`, { from: "nl" })).status).toBe(403);
    await setAi(true);
    const saved = { key: process.env.ANTHROPIC_API_KEY, token: process.env.ANTHROPIC_AUTH_TOKEN };
    delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_AUTH_TOKEN;
    expect((await admin.send("post", `/api/admin/pages/${id}/translations/en/ai-translate`, { from: "nl" })).status).toBe(503);
    if (saved.key) process.env.ANTHROPIC_API_KEY = saved.key;
    if (saved.token) process.env.ANTHROPIC_AUTH_TOKEN = saved.token;
  });

  it.skipIf(Boolean(process.env.API_TARGET_URL))("create an unpublished, marked draft with links unchanged", async () => {
    setTranslator(async (strings) => strings.map((s) => `[EN] ${s}`));
    const r = await admin.send("post", `/api/admin/pages/${id}/translations/en/ai-translate`, { from: "nl" });
    expect(r.status).toBe(200);
    const en = await prisma.pageTranslation.findFirstOrThrow({ where: { pageId: id, locale: "en" }, include: { sections: true } });
    expect(en.title).toBe("[EN] Test AI pagina");
    expect(en.slug).toBe("en-test-ai-pagina");
    expect(en.status).toBe("DRAFT");
    expect(en.aiGeneratedAt).toBeTruthy();
    const data = en.sections[0]!.data as { title: string; primary: { label: string; href: string }; tone: string };
    expect(data.primary).toEqual({ label: "[EN] Contact", href: "/nl/contact" });
    expect(data.tone).toBe("primary");
    expect((en.seo as { title: string }).title).toBe("[EN] Onderhoud aan huis");
    // An existing version is only replaced after confirmation.
    expect((await admin.send("post", `/api/admin/pages/${id}/translations/en/ai-translate`, { from: "nl" })).status).toBe(409);
    // A person's save clears the AI marker.
    await admin.send("put", `/api/admin/pages/${id}/translations/en`, { title: "Test AI page", slug: "en-test-ai-pagina", summary: "", seo: {}, sections: [{ type: "richText", data: { title: "", html: "<p>Checked by a person</p>" } }] });
    expect((await prisma.pageTranslation.findFirstOrThrow({ where: { pageId: id, locale: "en" } })).aiGeneratedAt).toBeNull();
  });

  it.skipIf(Boolean(process.env.API_TARGET_URL))("stage a live target instead of changing what visitors see", async () => {
    expect((await admin.send("post", `/api/admin/pages/${id}/translations/en/transition`, { to: "PUBLISHED" })).status).toBe(200);
    const r = await admin.send("post", `/api/admin/pages/${id}/translations/en/ai-translate`, { from: "nl", overwrite: true });
    expect(r.body.staged).toBe(true);
    const en = await prisma.pageTranslation.findFirstOrThrow({ where: { pageId: id, locale: "en" } });
    expect(en.title).toBe("Test AI page"); // live unchanged
    expect((en.draft as { title: string }).title).toBe("[EN] Test AI pagina");
  });
});
