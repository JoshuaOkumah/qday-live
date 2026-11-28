import { defineConfig, devices } from "@playwright/test";
// Before/after screenshots for the UI pass. Run: npx playwright test -c e2e/ui-shots/config.ts
// (PHASE=before|after). Not part of the test suite (*.ui.ts).
export default defineConfig({
  testDir: ".",
  testMatch: "*.ui.ts",
  timeout: 120_000,
  reporter: "list",
  use: { baseURL: "http://localhost:4173", reducedMotion: "reduce" },
  projects: [
    { name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npm run build -w apps/web && npm run preview -w apps/web -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    cwd: "../..",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
