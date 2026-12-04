// Every public page in the sitemap, in both languages: loads, is well-formed, and passes axe (WCAG 2.2 AA).
import { expect, test } from "@playwright/test";
import { expectAccessible, sitemapPaths, watchErrors } from "./helpers";

test("every sitemap page loads, is well-formed and accessible", async ({ page, request }) => {
  test.setTimeout(15 * 60_000);
  const paths = await sitemapPaths(request);
  expect(paths.length).toBeGreaterThan(10);
  expect(paths.some((p) => p.startsWith("/nl")) && paths.some((p) => p.startsWith("/en"))).toBe(true);

  const problems: string[] = [];
  for (const path of paths) {
    await test.step(path, async () => {
      const errors = watchErrors(page);
      const res = await page.goto(path, { waitUntil: "load" });
      if (res?.status() !== 200) problems.push(`${path}: HTTP ${res?.status()}`);
      const lang = await page.locator("html").getAttribute("lang");
      if (!lang?.startsWith(path.split("/")[1]!)) problems.push(`${path}: <html lang="${lang}">`);
      if (!(await page.title()).trim()) problems.push(`${path}: empty <title>`);
      const h1 = await page.locator("h1").count();
      if (h1 !== 1) problems.push(`${path}: ${h1} <h1> elements`);
      if (!(await page.locator('link[rel="canonical"]').count())) problems.push(`${path}: no canonical link`);
      if (!(await page.locator("main").count())) problems.push(`${path}: no <main> landmark`);
      try {
        await expectAccessible(page, path);
      } catch (e) {
        problems.push(String((e as Error).message).split("\n").slice(0, 12).join("\n"));
      }
      problems.push(...errors.map((e) => `${path}: ${e}`));
    });
  }
  expect(problems).toEqual([]);
});

test("unknown addresses return 404 with a helpful page", async ({ page }) => {
  for (const path of ["/nl/bestaat-niet-xyz", "/en/does-not-exist-xyz"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('a[href^="/"]').first()).toBeVisible();
  }
});

test("the root address sends visitors to their language", async ({ browser }) => {
  for (const [accept, lang] of [["en-GB,en;q=0.9", "en"], ["nl-NL,nl;q=0.9", "nl"], ["de-DE", "nl"]] as const) {
    const ctx = await browser.newContext({ locale: accept.split(",")[0], extraHTTPHeaders: { "accept-language": accept } });
    const page = await ctx.newPage();
    await page.goto("/");
    expect(new URL(page.url()).pathname, accept).toBe(`/${lang}`);
    await ctx.close();
  }
});

test("private areas are not indexed", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  for (const p of ["/admin", "/api/"]) expect(robots).toContain(`Disallow: ${p}`);
  const admin = await request.get("/admin/login");
  expect(admin.headers()["x-robots-tag"]).toContain("noindex");
});
