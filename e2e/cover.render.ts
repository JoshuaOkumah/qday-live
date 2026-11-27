// Renders apps/web/tools/cover.html at 1200x630 to the cover and social image.
// Run: npm run cover   (needs the Vite dev server; the script starts it)
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";

const server = spawn("npx", ["vite", "--port", "5199", "--strictPort"], { cwd: "apps/web", shell: true, stdio: "ignore" });
try {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
  for (let i = 0; i < 60; i++) {
    try {
      await page.goto("http://localhost:5199/tools/cover.html");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  await page.waitForSelector(".cover");
  await page.evaluate(() => document.fonts.ready);
  for (const out of ["apps/web/public/og.png", "docs/cover.png"]) await page.screenshot({ path: out });
  await browser.close();
  console.log("wrote apps/web/public/og.png and docs/cover.png");
} finally {
  server.kill();
}
