import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Test-only fakes: a stand-in QoreX provider and stubbed /api replies.
const ADDR = "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s";
const HASH = "CD".repeat(32);

async function axe(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), where).toEqual([]);
}

type Fake = { evmChain?: string; sign?: "ok" | "decline" | "no-pqc" | "fail" };

async function fakeQorex(page: Page, f: Fake = {}) {
  await page.addInitScript((f: Fake) => {
    const native = {
      isQoreX: true,
      capabilities: ["listAccounts", "signAndBroadcast"],
      enable: async () => null,
      getKey: async () => ({ name: "QoreX", algo: "secp256k1", pubKey: [], address: [], bech32Address: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s", isNanoLedger: false }),
      signDirect: async () => {
        throw new Error("not used");
      },
      signAndBroadcast: async (req: { memo: string }) => {
        (window as any).__sentMemo = req.memo;
        if (f.sign === "decline") throw Object.assign(new Error("User rejected the request"), { code: 4001 });
        if (f.sign === "no-pqc") throw Object.assign(new Error("pqc-key-missing"), { code: 4100 });
        if (f.sign === "fail") return { txHash: "EE".repeat(32), code: 5, shield: "classical" };
        return { txHash: "CD".repeat(32), code: 0, height: 10, shield: "shielded" };
      },
    };
    (window as any).qorex = { native, evm: { request: async () => f.evmChain ?? "0x2648" } };
  }, f);
}

function verifyBody(protectedTx: boolean, recording = "pending") {
  const checks = [
    ["included", "in a block, accepted (code 0)", "code 0 · block 123"],
    ["pq-present", "post-quantum signature attached", "1 ML-DSA-87 layer(s)"],
    ["pq-verified", "ML-DSA-87 signature verified against the registered key", "verified (sign-bytes v2)"],
    ["tier", "security tier is pqc", "tier pqc"],
    ["memo", "memo matches this session", 'memo "QDAYLIVE v1 n0nce"'],
    ["self-send", "1 uqor to your own address", `1 uqor from ${ADDR} to ${ADDR}`],
  ].map(([id, label, detail], i) => ({ id, label, detail, pass: protectedTx || i !== 2 }));
  return {
    protected: protectedTx,
    checks,
    tx: { txHash: HASH, height: "123", code: 0, memo: "QDAYLIVE v1 n0nce", signer: ADDR, tier: "pqc", pqLayer: { present: true, verified: protectedTx, count: 1, reason: null } },
    txUrl: `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${HASH}`,
    survivor: protectedTx
      ? { txHash: HASH, qorAddress: ADDR, evmAddress: "0x135e5891e4d7d1fc31F40B069361920F858a1cc2", height: "123", verifiedAt: "2026-11-28T10:00:00Z", recording: { status: recording, updatedAt: "2026-11-28T10:00:00Z" } }
      : null,
    registry: "0x00000000000000000000000000000000000000aa",
  };
}

async function stubApi(page: Page, verify: unknown, survivorAfter?: unknown) {
  await page.route("**/api/health", (r) => r.fulfill({ json: { ok: true } }));
  await page.route("**/api/act2/latest", (r) => r.fulfill({ json: { latest: null } }));
  await page.route("**/api/sessions", (r) =>
    r.fulfill({ json: { sessionId: "s1", nonce: "n0nce", memo: "QDAYLIVE v1 n0nce", expiresAt: new Date(Date.now() + 1800_000).toISOString() } }),
  );
  await page.route("**/api/act3/verify", (r) => r.fulfill({ json: verify }));
  if (survivorAfter) await page.route(`**/api/act3/survivor/${HASH}`, (r) => r.fulfill({ json: survivorAfter }));
}

async function openAct3(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "start" }).first().click();
  await page.getByRole("button", { name: "3 · protect" }).click();
  await expect(page.getByRole("heading", { name: "act 3 · protect yourself" })).toBeVisible();
}

test("act 3: without QoreX, explains it and offers install links", async ({ page }) => {
  await stubApi(page, {});
  await openAct3(page);
  await expect(page.getByText("QoreX not found", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "chrome / brave / edge" })).toHaveAttribute("href", /chromewebstore/);
  await expect(page.getByRole("link", { name: "android" })).toHaveAttribute("href", /play\.google/);
  await axe(page, "act 3 not installed");
});

test("act 3: protected only after the server's checks, then recorded after the receipt", async ({ page }) => {
  await fakeQorex(page);
  const recorded = { ...verifyBody(true).survivor, recording: { status: "recorded", evmTxHash: "0x" + "12".repeat(32), windowTxHash: "AA".repeat(32), updatedAt: "x" } };
  await stubApi(page, verifyBody(true, "pending"), recorded);
  await openAct3(page);
  await axe(page, "act 3 ready");

  await page.getByRole("button", { name: "connect qorex" }).click();
  await expect(page.locator("dd", { hasText: ADDR }).first()).toBeVisible();
  await expect(page.getByText("survived q-day")).toHaveCount(0);

  await page.getByRole("button", { name: "send 0.000001 QOR to myself" }).click();
  await expect(page.getByText("survived q-day")).toBeVisible();
  expect(await page.evaluate(() => (window as any).__sentMemo)).toBe("QDAYLIVE v1 n0nce");
  // Payoff first; the six checks are one tap away.
  await expect(page.getByRole("heading", { name: "your wallet survives q-day" })).toBeVisible();
  await expect(page.getByText("protected · all 6 checks passed")).toBeHidden();
  await expect(page.locator(".stepper__step.is-done")).toHaveText(/protect/);
  await page.getByRole("button", { name: "show verification details" }).click();
  await expect(page.getByText("protected · all 6 checks passed")).toBeVisible();
  // Amounts read in QOR; terms explain themselves on tap.
  await expect(page.getByText("0.000001 QOR to your own address")).toBeVisible();
  const term = page.getByRole("button", { name: "ML-DSA-87" }).first();
  await expect(page.getByText(/NIST FIPS 204/).first()).toBeHidden();
  await term.click();
  await expect(term).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/NIST FIPS 204/).first()).toBeVisible();
  await expect(page.getByRole("img", { name: "held", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: HASH })).toHaveAttribute("href", /cosmos\/tx\/v1beta1\/txs/);

  // "recorded" appears only once the server reports the receipt.
  await expect(page.getByRole("img", { name: "survivor recorded" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("0x" + "12".repeat(32))).toBeVisible();
  // Survivor card: real image + prefilled post.
  const card = page.getByRole("img", { name: /^Survivor card: I survived Q-Day on QoreChain/ });
  await expect(card).toBeVisible();
  expect(await card.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200);
  const href = decodeURIComponent((await page.getByRole("link", { name: "post on x" }).getAttribute("href"))!);
  expect(href).toContain("https://x.com/intent/tweet?text=I survived Q-Day on QoreChain");
  expect(href).toContain("CDCDCDCD…CDCDCD");
  expect(href).toContain("#BuildBeforeQDay");
  await expect(page.getByRole("link", { name: "download image" })).toHaveAttribute("download", "i-survived-q-day.png");
  // Download gives a real PNG file.
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "download image" }).click()]);
  expect(dl.suggestedFilename()).toBe("i-survived-q-day.png");
  const { size } = await import("node:fs").then((fs) => dl.path().then((p) => fs.statSync(p)));
  expect(size).toBeGreaterThan(5_000);
  // "post on x" hands X the image too.
  await page.context().route("https://x.com/**", (r) => r.fulfill({ body: "x stub" }));
  if (test.info().project.name === "phone") {
    // Phones: the share sheet gets the PNG and the post text together.
    await page.evaluate(() => {
      const w = window as unknown as { __shared?: unknown };
      Object.assign(navigator, {
        canShare: () => true,
        share: async (d: ShareData) => {
          w.__shared = { n: d.files?.length, type: d.files?.[0]?.type, name: d.files?.[0]?.name, text: d.text };
        },
      });
    });
    await page.getByRole("link", { name: "post on x" }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __shared?: unknown }).__shared))
      .toMatchObject({ n: 1, type: "image/png", name: "i-survived-q-day.png", text: expect.stringContaining("#BuildBeforeQDay") });
  } else {
    // Laptops: the image is copied, then X opens with the text, and the page says to paste.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "post on x" }).click()]);
    await popup.waitForURL(/x\.com\/intent\/tweet\?text=I(%20|\+)survived/);
    await popup.close();
    await expect(page.getByRole("status").filter({ hasText: "Image copied" })).toBeVisible();
    const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types));
    expect(types).toContain("image/png");
  }
  await axe(page, "act 3 protected + recorded");

  // "try again" resets in place (no reload): result gone, still connected, a new session on the next send.
  const navigations: string[] = [];
  page.on("framenavigated", (f) => f === page.mainFrame() && navigations.push(f.url()));
  await page.getByRole("button", { name: "try again" }).click();
  await expect(page.getByRole("heading", { name: "your wallet survives q-day" })).toHaveCount(0);
  await expect(page.getByRole("img", { name: /^Survivor card/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "send 0.000001 QOR to myself" })).toBeVisible();
  expect(navigations).toEqual([]);
  await page.getByRole("button", { name: "send 0.000001 QOR to myself" }).click();
  await expect(page.getByRole("heading", { name: "your wallet survives q-day" })).toBeVisible();
  await axe(page, "act 3 protected + recorded");
});

test("act 3: a failing check means no badge and no 'survived'", async ({ page }) => {
  await fakeQorex(page);
  await stubApi(page, verifyBody(false));
  await openAct3(page);
  await page.getByRole("button", { name: "connect qorex" }).click();
  await page.getByRole("button", { name: "send 0.000001 QOR to myself" }).click();
  await expect(page.getByText("not protected", { exact: true })).toBeVisible();
  await expect(page.getByText("survived q-day")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "held", exact: true })).toHaveCount(0);
});

for (const [name, fake, title] of [
  ["wrong network", { evmChain: "0x2649" }, "Wrong network"],
  ["declined", { sign: "decline" }, "Declined"],
  ["key not registered", { sign: "no-pqc" }, "Post-quantum key not registered yet"],
  ["tx rejected", { sign: "fail" }, "Diana rejected the transaction"],
] as const) {
  test(`act 3: ${name} has its own clear state`, async ({ page }) => {
    await fakeQorex(page, fake as Fake);
    await stubApi(page, verifyBody(true));
    await openAct3(page);
    await page.getByRole("button", { name: "connect qorex" }).click();
    if (name !== "wrong network") await page.getByRole("button", { name: "send 0.000001 QOR to myself" }).click();
    await expect(page.locator(".issue-title")).toHaveText(title);
    await expect(page.getByRole("button", { name: "try again" })).toBeVisible();
    await expect(page.getByText("survived q-day")).toHaveCount(0);
    await axe(page, `act 3 ${name}`);
  });
}

test("act 3: 'watch a recorded run' replays the real F699BE1B run, labelled recorded, with chain links", async ({ page }) => {
  await stubApi(page, {});
  await openAct3(page); // no QoreX in this browser
  await page.getByRole("button", { name: "watch a recorded run" }).click();
  await expect(page.getByRole("heading", { name: /this wallet survived q-day/ })).toBeVisible();
  await expect(page.getByText("recorded run · 27 Nov 2026").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "your wallet survives q-day" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "recorded wallet" })).toBeVisible();
  await expect(page.locator(".actbanner--recorded")).toHaveText("recorded run · diana testnet · nothing live");
  await expect(page.locator(".caption")).toContainText("Nothing is being sent right now");
  const txLink = page.getByRole("link", { name: /F699BE1B/ }).first();
  await expect(txLink).toHaveAttribute("href", "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD");
  await expect(page.getByRole("link", { name: "A560A3A8…071DF3" })).toHaveAttribute("href", /A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3$/);
  // The recorded run's card says "recorded run", never "I survived".
  const rcard = page.getByRole("img", { name: /^Survivor card, recorded run from 27 Nov 2026/ });
  await expect(rcard).toBeVisible();
  expect(await rcard.getAttribute("alt")).not.toMatch(/I survived/i);
  const rhref = decodeURIComponent((await page.getByRole("link", { name: "post on x" }).getAttribute("href"))!);
  expect(rhref).toContain("recorded run");
  expect(rhref).not.toMatch(/I survived/i);
  expect(rhref).toContain("#BuildBeforeQDay");
  await axe(page, "act 3 recorded run");

  // A replay is not the visitor protecting their wallet: no tick for "protect".
  await expect(page.locator(".stepper__step.is-done")).toHaveCount(0);
  await page.getByRole("button", { name: "back to the live act" }).click();
  await expect(page.locator(".issue-title")).toHaveText("QoreX not found");
  await expect(page.getByRole("heading", { name: /this wallet survived/ })).toHaveCount(0);
  await expect(page.locator(".actbanner--live")).toHaveText("live · diana testnet");
});
