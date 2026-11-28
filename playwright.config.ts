import { defineConfig, devices } from "@playwright/test";

// End-to-end + accessibility pass against the production build (vite preview).
// The Act 2 tests stub /api in the browser so every state can be checked
// without a server or the demo account; the app itself never fakes a result.
export default defineConfig({
  testDir: "e2e",
  // Scratch folders for live/screenshot runs never belong to the suite.
  testIgnore: ["**/.*-tmp/**"],
  timeout: 60_000,
  reporter: "list",
  use: { baseURL: "http://localhost:4173", reducedMotion: "reduce" },
  projects: [
    { name: "laptop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npm run build -w apps/web && npm run preview -w apps/web -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: false, // always test the current build
    timeout: 120_000,
  },
});
