import { defineConfig, devices } from "@playwright/test";

// End-to-end and accessibility tests (docs/08). They run against a running site:
//   E2E_BASE_URL=http://localhost:3100 npm run e2e --workspace @fermeditech/web
// Prefer a production build (next build + next start): development mode adds overlays and is slow.
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
});
