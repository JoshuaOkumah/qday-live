import { defineConfig, devices } from "@playwright/test";

// Daily check of the LIVE site (https://qday-live.vercel.app) and its API.
// Read-only apart from one Act 2 attack, which Diana refuses at CheckTx (no fee,
// nothing spent). Run: npm run test:live
export default defineConfig({
  testDir: ".",
  timeout: 180_000, // the free API host sleeps; waking takes up to a minute
  retries: 1,
  reporter: [["list"], ["html", { open: "never", outputFolder: "../playwright-report-live" }]],
  outputDir: "../test-results-live",
  use: { baseURL: process.env.LIVE_URL ?? "https://qday-live.vercel.app", reducedMotion: "reduce", trace: "retain-on-failure" },
  projects: [
    { name: "laptop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
});
