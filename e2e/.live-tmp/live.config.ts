import { defineConfig, devices } from "@playwright/test";
export default defineConfig({ testDir: ".", timeout: 240_000, reporter: "list", workers: 1,
  use: { baseURL: "https://qday-live.vercel.app" },
  projects: [{ name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } }] });
