// Key screens and interactions in both languages, on desktop and mobile.
import { expect, test } from "@playwright/test";
import { expectAccessible, watchErrors } from "./helpers";

const SCREENS = ["/portal/login", "/portal/register", "/portal/forgot-password", "/admin/login", "/manufacturer/login", "/manufacturer/forgot-password", "/manufacturer/accept-invite?token=x"];

test("sign-in and registration screens are accessible @mobile", async ({ page }) => {
  for (const path of SCREENS) {
    const res = await page.goto(path);
    if (res?.status() === 404) continue; // registration can be switched off
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1"), path).toHaveCount(1);
    await expectAccessible(page, path);
  }
});

test("a wrong password shows an error that screen readers announce", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel(/e-?mail/i).fill("nobody@example.org");
  await page.getByLabel(/password|wachtwoord/i).fill("wrong-password-123");
  const sum = await page.locator("label[for=captcha] strong").innerText();
  await page.getByLabel(/security check/i).fill(String(sum.split("+").reduce((t, x) => t + Number(x.trim()), 0)));
  await page.getByRole("button", { name: /sign in|log in|inloggen/i }).click();
  await expect(page.locator('[role="alert"], [aria-live="assertive"], [aria-live="polite"]').filter({ hasText: /.+/ }).first()).toBeVisible();
});

test("the language switcher keeps the page", async ({ page }) => {
  await page.goto("/nl/diensten");
  await page.locator('a[hreflang="en"], a[lang="en"]').first().click();
  await expect(page).toHaveURL(/\/en\/services$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("the skip link is the first keyboard stop and moves to the main content @mobile", async ({ page }) => {
  await page.goto("/nl");
  await page.keyboard.press("Tab");
  const skip = page.locator(":focus");
  await expect(skip).toBeVisible();
  const href = await skip.getAttribute("href");
  expect(href).toMatch(/^#.+/);
  await page.keyboard.press("Enter");
  await expect(page.locator(href!)).toBeAttached();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
});

test("pages render without console errors @mobile", async ({ page }) => {
  for (const path of ["/nl", "/en", "/nl/producten", "/en/products", "/nl/kennisbank", "/en/knowledge"]) {
    const errors = watchErrors(page);
    const res = await page.goto(path, { waitUntil: "networkidle" });
    expect(res?.status(), path).toBe(200);
    expect(errors, path).toEqual([]);
  }
});

test("no horizontal scrolling on a phone @mobile", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile only");
  for (const path of ["/nl", "/en/products", "/nl/kennisbank", "/portal/login"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
  }
});
