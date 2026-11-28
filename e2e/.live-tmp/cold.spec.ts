import { test, expect } from "@playwright/test";
test("cold start: judge goes straight to act 2", async ({ page }) => {
  const t0 = Date.now();
  const s = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
  page.on("response", (r) => { if (r.url().includes("onrender.com")) console.log(`  ${s()} api ${r.request().method()} ${new URL(r.url()).pathname} -> ${r.status()}`); });
  await page.goto("/");
  console.log(`${s()} first screen visible: ${await page.getByRole("button", { name: "start" }).isVisible()}`);
  await page.getByRole("button", { name: "start" }).click();
  await page.getByRole("button", { name: "2 · try" }).click();
  await page.getByRole("button", { name: "attack: send with lock 1 only" }).click();
  let last = "";
  for (;;) {
    const state = await page.evaluate(() => {
      const spin = document.querySelector(".spinner")?.textContent?.trim();
      const verdict = document.querySelector(".evidence-meta")?.textContent?.trim();
      const err = document.querySelector(".error-detail")?.textContent?.trim();
      const dlg = document.querySelector(".dialogue li:last-child, .dialogue p")?.textContent?.trim();
      return verdict ? `RESULT ${verdict}` : err ? `ERROR ${err}` : spin ? `waiting: "${spin}" | guide: "${dlg}"` : `other | guide: "${dlg}"`;
    });
    if (state !== last) { console.log(`${s()} ${state}`); last = state; }
    if (state.startsWith("RESULT") || state.startsWith("ERROR") || Date.now() - t0 > 200_000) break;
    await page.waitForTimeout(1000);
  }
  await page.screenshot({ path: "e2e/.live-tmp/cold-final.png" });
});
