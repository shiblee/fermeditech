// Link crawl (docs/08: "every link resolves"): every same-site link and image on every sitemap page.
import { expect, test } from "@playwright/test";
import { sitemapPaths } from "./helpers";

test("every internal link and image on public pages resolves", async ({ page, request }) => {
  test.setTimeout(15 * 60_000);
  const origin = new URL(test.info().project.use.baseURL!).origin;
  const found = new Map<string, string>(); // target → first page that links to it
  for (const path of await sitemapPaths(request)) {
    await page.goto(path);
    const targets = await page.$$eval("a[href], img[src], link[rel=alternate][href]", (els) =>
      els.map((e) => (e as HTMLAnchorElement).href || (e as HTMLImageElement).currentSrc || (e as HTMLImageElement).src),
    );
    for (const t of targets) {
      const u = new URL(t, origin);
      if (u.origin !== origin || u.protocol === "mailto:" || u.protocol === "tel:") continue;
      u.hash = "";
      if (!found.has(u.href)) found.set(u.href, path);
    }
  }
  expect(found.size).toBeGreaterThan(20);

  const broken: string[] = [];
  for (const [target, from] of found) {
    const res = await request.get(target, { maxRedirects: 5 });
    if (res.status() >= 400) broken.push(`${res.status()} ${new URL(target).pathname} (linked from ${from})`);
  }
  expect(broken).toEqual([]);
});
