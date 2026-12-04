// Admin, portal and manufacturer screens, signed in (axe WCAG 2.2 AA + no errors). Needs the test accounts:
//   npm run e2e:users --workspace @fermeditech/api -- ../web/e2e/.users.json
// The staff account is a read-only Auditor, so these tests cannot change data.
import { existsSync, readFileSync } from "node:fs";
import { generateSync } from "otplib";
import { expect, test, type Page } from "@playwright/test";
import { expectAccessible, watchErrors } from "./helpers";

const FILE = new URL("./.users.json", import.meta.url);
const users = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : null;
// State-changing API calls are checked against the API's WEB_ORIGIN, which can differ from the test address.
const ORIGIN = process.env.E2E_ORIGIN ?? "http://localhost:3100";

const ADMIN = [
  "/admin", "/admin/announcements", "/admin/assignments", "/admin/attributes", "/admin/audit", "/admin/blog", "/admin/categories", "/admin/customers",
  "/admin/destinations", "/admin/devices", "/admin/documents", "/admin/email-logs", "/admin/email-templates", "/admin/holiday",
  "/admin/inquiries", "/admin/inventory", "/admin/languages", "/admin/manufacturers", "/admin/media", "/admin/menus",
  "/admin/organizations", "/admin/pages", "/admin/partners", "/admin/privacy", "/admin/products", "/admin/quotations",
  "/admin/redirects", "/admin/rentals", "/admin/rentals/calendar", "/admin/reports", "/admin/retention", "/admin/roles",
  "/admin/service", "/admin/settings", "/admin/technicians", "/admin/training", "/admin/translations", "/admin/users",
];
const PORTAL = [
  "/portal", "/portal/devices", "/portal/devices/new", "/portal/holiday", "/portal/notifications", "/portal/profile",
  "/portal/quotations", "/portal/rentals", "/portal/rentals/new", "/portal/service", "/portal/service/new", "/portal/training",
];

const MANUFACTURER = ["/manufacturer", "/manufacturer/products", "/manufacturer/units", "/manufacturer/settings"];

async function signIn(page: Page, who: "staff" | "customer" | "manufacturer") {
  const u = users[who];
  let captcha: { token: string; answer: string } | undefined;
  if (who === "staff") {
    const c = await (await page.request.get("/api/auth/captcha")).json();
    captcha = { token: c.token, answer: String(c.question.split("+").reduce((t: number, x: string) => t + Number(x.trim()), 0)) };
  }
  const login = await page.request.post("/api/auth/login", { headers: { Origin: ORIGIN }, data: { email: u.email, password: u.password, captcha } });
  expect(login.status(), await login.text()).toBe(200);
  const body = await login.json();
  if (who === "staff" && body.mfa !== "NOT_REQUIRED") {
    const { csrf } = body;
    const v = await page.request.post("/api/auth/mfa/verify", { headers: { Origin: ORIGIN, "x-csrf-token": csrf }, data: { code: generateSync({ secret: u.mfaSecret }) } });
    expect(v.status(), await v.text()).toBe(200);
  }
}

async function checkScreens(page: Page, paths: string[]) {
  const problems: string[] = [];
  for (const path of paths) {
    await test.step(path, async () => {
      const errors = watchErrors(page);
      const res = await page.goto(path, { waitUntil: "load" });
      // Screens load their data after the first paint; some keep polling, so network idle may never come.
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
      await page.locator("h1").first().waitFor({ timeout: 10_000 }).catch(() => {});
      if (res?.status() !== 200) problems.push(`${path}: HTTP ${res?.status()}`);
      if (new URL(page.url()).pathname.endsWith("/login")) problems.push(`${path}: sent to the sign-in page`);
      const h1 = await page.locator("h1").count();
      if (h1 !== 1) problems.push(`${path}: ${h1} <h1> elements`);
      try {
        await expectAccessible(page, path);
      } catch (e) {
        problems.push(String((e as Error).message).split("\n").slice(0, 14).join("\n"));
      }
      problems.push(...errors.map((e) => `${path}: ${e}`));
    });
  }
  expect(problems).toEqual([]);
}

test.describe("signed in", () => {
  test.skip(!users, "test accounts missing: run npm run e2e:users (see the top of this file)");

  test("admin screens are accessible and load without errors", async ({ page }) => {
    test.setTimeout(10 * 60_000);
    await signIn(page, "staff");
    await checkScreens(page, ADMIN);
  });

  test("portal screens are accessible and load without errors @mobile", async ({ page }) => {
    test.setTimeout(10 * 60_000);
    await signIn(page, "customer");
    await checkScreens(page, PORTAL);
  });

  test("manufacturer portal screens are accessible and load without errors @mobile", async ({ page }) => {
    test.skip(!users.manufacturer, "test accounts are from before the manufacturer portal: run npm run e2e:users again");
    test.setTimeout(5 * 60_000);
    await signIn(page, "manufacturer");
    await checkScreens(page, MANUFACTURER);
  });
});
