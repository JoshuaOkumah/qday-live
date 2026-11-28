import { test } from "@playwright/test";
test("cold start: judge goes straight to act 2", async ({ page }) => {
  const t0 = Date.now();
  const s = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
  page.on("response", (r) => { if (r.url().includes("onrender.com")) console.log(`  ${s()} api ${r.request().method()} ${new URL(r.url()).pathname} -> ${r.status()}`); });
  await page.goto("/");
  console.log(`${s()} first screen, start visible: ${await page.getByRole("button", { name: "start" }).isVisible()}`);
  await page.getByRole("button", { name: "start" }).click();
  await page.getByRole("button", { name: "2 · try" }).click();
  await page.getByRole("button", { name: "attack: send with lock 1 only" }).click();
  let last = "", shot = false;
  for (;;) {
    const st = await page.evaluate(() => {
      const spin = document.querySelector(".spinner")?.textContent?.trim();
      const meta = document.querySelector(".evidence-meta")?.textContent?.trim();
      const err = document.querySelector(".error-detail")?.textContent?.trim();
      const live = /live · just now|recent real result/.test(meta ?? "");
      if (live) return `RESULT ${meta}`;
      if (!spin && err && !/waking/.test(err)) return `ERROR ${err}`;
      return `waiting: "${spin ?? "-"}" | evidence shown: "${meta ?? "none"}" | note: "${(err ?? "").slice(0, 60)}"`;
    });
    if (st !== last) { console.log(`${s()} ${st}`); last = st; }
    if (!shot && st.includes("waking our server")) { await page.waitForTimeout(500); await page.screenshot({ path: "e2e/.cold-tmp/waking.png" }); shot = true; }
    if (st.startsWith("RESULT") || st.startsWith("ERROR") || Date.now() - t0 > 200_000) break;
    await page.waitForTimeout(1000);
  }
});
