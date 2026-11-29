import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// Real wallet-check replies from Diana (captured 29 Nov 2026 with apps/server/src/wallet/check.ts).
const WALLET = JSON.parse(readFileSync("e2e/ui-shots/wallet-recorded.json", "utf8"));

// /api answers below are REAL recorded results (docs/onchain-evidence.md), not invented ones.
const PHASE = process.env.PHASE ?? "before";
const out = (name: string, device: string) => `docs/ui-pass/${PHASE}/${name}-${device}.png`;

const ACT2 = {
  cached: false, ageMs: 50,
  result: {
    id: "x", ranAt: "2026-11-27T14:56:08.000Z",
    network: { name: "diana testnet", chainId: "qorechain-diana", rest: "https://api-testnet.qore.host" },
    demo: { address: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s", pqcKey: { registered: true, algorithm: "dilithium5", keyType: "hybrid", sinceHeight: "10855188" } },
    attacker: { address: "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv" },
    sent: { message: "/cosmos.bank.v1beta1.MsgSend", from: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s", to: "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv", amount: "1 uqor", memo: "QDAYLIVE v1 act2 classic-only f454fc10", signatures: "classic secp256k1 only", pqSignatureAttached: false },
    response: { code: 20, codespace: "pqc", raw_log: "account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key and must include the hybrid signature extension (hybrid mode: required): hybrid PQC signature required", txhash: "E5B544E4A1200D966DBC25B40DC40416BFD7617FFA159495618B125988431A22", height: "0" },
    included: null, verdict: "refused", pqRelated: true, txUrl: null,
  },
};

const ME = "qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3";
const F699 = "F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD";
const ACT3 = {
  protected: true,
  checks: [
    ["included", "in a block, accepted (code 0)", "code 0 · block 10858954"],
    ["pq-present", "post-quantum signature attached", "1 ML-DSA-87 layer(s)"],
    ["pq-verified", "ML-DSA-87 signature verified against the registered key", "verified (sign-bytes v2)"],
    ["tier", "security tier is pqc", "tier pqc"],
    ["memo", "memo matches this session", 'memo "QDAYLIVE v1 9b1a5526410ee446"'],
    ["self-send", "1 uqor to your own address", `1 uqor from ${ME} to ${ME}`],
  ].map(([id, label, detail]) => ({ id, label, detail, pass: true })),
  tx: { txHash: F699, height: "10858954", code: 0, memo: "QDAYLIVE v1 9b1a5526410ee446", signer: ME, tier: "pqc", pqLayer: { present: true, verified: true, count: 1, reason: null } },
  txUrl: `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${F699}`,
  survivor: { txHash: F699, qorAddress: ME, evmAddress: "0xB13B68f851Bc7d8212dFfC6bd51eF31D0A17E418", height: "10858954", verifiedAt: "2026-11-27T16:25:00Z",
    recording: { status: "recorded", evmTxHash: "0x5e305a5fcbf6a65785db2a01f89b0f035a22d908304b0836000444a2129af8b5", windowTxHash: "A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3", updatedAt: "2026-11-27T16:25:10Z" } },
  registry: "0x5052F70e70b69B88906A9C3870c0b5B06E87f29a",
};

async function stub(page: Page) {
  await page.route("**/api/health", (r) => r.fulfill({ json: { ok: true } }));
  await page.route("**/api/act2/latest", (r) => r.fulfill({ json: { latest: null } }));
  await page.route("**/api/act2/attack", (r) => r.fulfill({ json: ACT2 }));
  await page.route("**/api/sessions", (r) => r.fulfill({ json: { sessionId: "s", nonce: "9b1a5526410ee446", memo: "QDAYLIVE v1 9b1a5526410ee446", expiresAt: new Date(Date.now() + 1e6).toISOString() } }));
  await page.route("**/api/act3/verify", (r) => r.fulfill({ json: ACT3 }));
  await page.route("**/api/wallet/**", (r) =>
    r.fulfill({ json: r.request().url().includes("qor1kyak") ? WALLET.registered : WALLET.unregistered }),
  );
  await page.route("**/api/survivors", (r) => r.fulfill({ json: { registry: ACT3.registry, records: 3, wallets: 1, excludedWallets: 1, scannedToBlock: "1", checkedAt: "x" } }));
  await page.addInitScript((me: string) => {
    (window as any).qorex = { native: { isQoreX: true, capabilities: ["signAndBroadcast"], enable: async () => null,
      getKey: async () => ({ bech32Address: me }), signDirect: async () => { throw new Error("unused"); },
      signAndBroadcast: async () => ({ txHash: "F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD", code: 0, shield: "shielded" }) },
      evm: { request: async () => "0x2648" } };
  }, ME);
}

const nav = (page: Page, label: string) => page.locator("nav[aria-label='acts']").getByRole("button", { name: label }).click();

test("screens", async ({ page }, info) => {
  const d = info.project.name;
  await stub(page);
  await page.goto("/");
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("0-intro", d), fullPage: true });
  if (PHASE.startsWith("extras")) {
    const box = page.getByRole("textbox", { name: "qor1 address" }).first();
    const section = page.locator(".walletcheck").first();
    await box.fill("qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3");
    await page.getByRole("button", { name: "check", exact: true }).first().click();
    await expect(page.getByText("second lock registered.")).toBeVisible();
    await section.screenshot({ path: out("0b-walletcheck-registered", d) });
    await box.fill("qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv");
    await page.getByRole("button", { name: "check", exact: true }).first().click();
    await expect(page.getByText("no second lock registered yet.")).toBeVisible();
    await page.getByText("show raw responses").click();
    await section.screenshot({ path: out("0c-walletcheck-unregistered-raw", d) });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.getByRole("button", { name: "start" }).first().click();

  await page.getByRole("button", { name: "create wallet" }).click();
  await page.getByRole("button", { name: "attack: recover the key" }).click();
  await page.getByRole("button", { name: "sign forged transfers" }).click({ timeout: 30_000 });
  await expect(page.getByRole("img", { name: "demo coins in wallet: 0" })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: out("1-act1-drained", d), fullPage: true });

  await nav(page, "2 · try");
  if (PHASE.startsWith("extras")) await page.screenshot({ path: out("2a-act2-idle", d), fullPage: true });
  await page.getByRole("button", { name: "attack: send with lock 1 only" }).click();
  await expect(page.getByText("refused by diana · post-quantum check").first()).toBeVisible();
  await page.screenshot({ path: out("2-act2-refused", d), fullPage: true });

  await nav(page, "3 · protect");
  await page.getByRole("button", { name: "connect qorex" }).click();
  await page.getByRole("button", { name: /send .* to myself/ }).click();
  await expect(page.getByText("survived q-day").first()).toBeVisible();
  await page.screenshot({ path: out("3-act3-protected", d), fullPage: true });
});
