import { test, expect } from "@playwright/test";

// Short daily check against the real site, the real API and the real Diana testnet.
// It fails loudly if anything a judge would click is broken.

const API = process.env.LIVE_API_URL ?? "https://qday-live-api.onrender.com";
const RECORDED_TX = "F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD";
const DEMO = "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s";

test.describe.configure({ mode: "serial" });

test("API wakes and answers /api/health", async ({ request }) => {
  const res = await request.get(`${API}/api/health`, { timeout: 120_000 });
  expect(res.status()).toBe(200);
  expect((await res.json()).ok).toBe(true);
});

test("landing loads: headline, start, proof link", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Q-Day Live/i);
  await expect(page.getByRole("heading", { level: 1, name: "watch a wallet get broken. then watch qorechain stop it." })).toBeVisible();
  await expect(page.getByRole("button", { name: "start" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /F699BE1BF3/ })).toHaveAttribute("href", /cosmos\/tx\/v1beta1\/txs\/F699BE1B/);
});

test("act 2 on Diana: the thief's classic-only key swap is refused for the post-quantum reason", async ({ page }, info) => {
  test.skip(info.project.name !== "laptop", "one live attack per run is enough");
  await page.goto("/");
  await page.getByRole("button", { name: "start" }).first().click();
  await page.getByRole("button", { name: "2 · try" }).click();
  await page.getByRole("button", { name: "attack: swap lock 2 using lock 1 only" }).click();
  // The live result (or a fresh reuse of one), never the bundled recorded run.
  await expect(page.getByText("refused by diana · post-quantum check").first()).toBeVisible({ timeout: 150_000 });
  await expect(page.getByRole("img", { name: "held", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "diana's answer" }).locator(".evidence__response").first()).toContainText("needs the hybrid signature");
});

test("wallet check answers from Diana for the demo account", async ({ request }, info) => {
  test.skip(info.project.name !== "laptop", "API check, once per run");
  const res = await request.get(`${API}/api/wallet/${DEMO}`, { timeout: 120_000 });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.pqcKey.registered).toBe(true);
  expect(body.pqcKey.algorithm).toBe("dilithium5");
  expect(body.publicKey.exposed).toBe(true);
});

test("survivor card page and image are served for the recorded run", async ({ request }, info) => {
  test.skip(info.project.name !== "laptop", "API check, once per run");
  const page = await request.get(`/card/${RECORDED_TX}?run=recorded`);
  expect(page.status()).toBe(200);
  expect(await page.text()).toContain('name="twitter:card" content="summary_large_image"');
  const img = await request.get(`/card/${RECORDED_TX}.png?run=recorded`);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toBe("image/png");
});
