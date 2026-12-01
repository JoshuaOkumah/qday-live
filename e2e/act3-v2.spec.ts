import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Act 3, V2 (server feature flag): the survivor signs their record with QoreX signArbitrary and
// SurvivorRegistryV2 checks the ML-DSA-87 signature on chain. TEST-ONLY fakes and stubs.

const ADDR = "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s";
const EVM = "0x135e5891e4d7d1fc31F40B069361920F858a1cc2";
const HASH = "CD".repeat(32);
const V2 = "0x00000000000000000000000000000000000000b2";
const MESSAGE = `QDAYLIVE-SURVIVOR-V2|evm-chain:9800|contract:${V2}|account:${EVM.toLowerCase()}|nonce:0|native-tx:${HASH}`;
const REC_TX = "0x" + "34".repeat(32);

async function axe(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), where).toEqual([]);
}

async function fakeQorex(page: Page, opts: { canSignMessages: boolean }) {
  await page.addInitScript((o: { canSignMessages: boolean }) => {
    const native = {
      isQoreX: true,
      capabilities: o.canSignMessages ? ["listAccounts", "signAndBroadcast", "signArbitrary"] : ["listAccounts", "signAndBroadcast"],
      enable: async () => null,
      getKey: async () => ({ name: "QoreX", algo: "secp256k1", pubKey: [], address: [], bech32Address: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s", isNanoLedger: false }),
      signDirect: async () => {
        throw new Error("not used");
      },
      signAndBroadcast: async () => ({ txHash: "CD".repeat(32), code: 0, height: 10, shield: "shielded" }),
      signArbitrary: async (chainId: string, signer: string, data: string) => {
        (window as any).__signed = { chainId, signer, data };
        if (!o.canSignMessages) throw new Error("QoreX: signArbitrary not yet supported");
        return { signatureType: "ml-dsa-87-hybrid", classical: { keyType: "secp256k1", publicKey: "AA==", signature: "AA==" }, pq: { algorithmId: 1, signature: btoa("x".repeat(4627)) } };
      },
    };
    (window as any).qorex = { native, evm: { request: async () => "0x2648" } };
  }, opts);
}

const verifyBody = {
  protected: true,
  checks: ["included", "pq-present", "pq-verified", "tier", "memo", "self-send"].map((id) => ({ id, label: id, detail: id, pass: true })),
  tx: { txHash: HASH, height: "123", code: 0, memo: "QDAYLIVE v1 n0nce", signer: ADDR, tier: "pqc", pqLayer: { present: true, verified: true, count: 1, reason: null } },
  txUrl: `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${HASH}`,
  survivor: { txHash: HASH, qorAddress: ADDR, evmAddress: EVM, height: "123", verifiedAt: "x", recording: { status: "recorded", evmTxHash: "0x" + "12".repeat(32), updatedAt: "x" } },
  registry: "0x00000000000000000000000000000000000000aa",
};

async function stub(page: Page, v2: { configured: boolean; record?: unknown }) {
  const posted: unknown[] = [];
  await page.route("**/api/health", (r) => r.fulfill({ json: { ok: true } }));
  await page.route("**/api/act2/latest", (r) => r.fulfill({ json: { latest: null } }));
  await page.route("**/api/survivors", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/sessions", (r) => r.fulfill({ json: { sessionId: "s1", nonce: "n0nce", memo: "QDAYLIVE v1 n0nce", expiresAt: new Date(Date.now() + 1800_000).toISOString() } }));
  await page.route("**/api/act3/verify", (r) => r.fulfill({ json: verifyBody }));
  await page.route(`**/api/act3/survivor/${HASH}`, (r) => r.fulfill({ json: verifyBody.survivor }));
  await page.route("**/api/act3/v2", (r) => r.fulfill({ json: { configured: v2.configured, contract: v2.configured ? V2 : null } }));
  await page.route("**/api/act3/v2/prepare", (r) =>
    r.fulfill({ json: { contract: V2, chainId: "qorechain-diana", account: EVM, qorAddress: ADDR, nativeTxHash: HASH, message: MESSAGE } }),
  );
  await page.route("**/api/act3/v2/record", (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: v2.record });
  });
  return posted;
}

async function protect(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "start" }).first().click();
  await page.getByRole("button", { name: "3 · protect" }).click();
  await page.getByRole("button", { name: "connect qorex" }).click();
  await page.getByRole("button", { name: "send 0.000001 QOR to myself" }).click();
  await expect(page.getByRole("heading", { name: "your wallet survives q-day" })).toBeVisible();
}

test("v2 off (flag unset): no V2 step, V1 stays the path", async ({ page }) => {
  await fakeQorex(page, { canSignMessages: true });
  await stub(page, { configured: false });
  await protect(page);
  await expect(page.getByRole("img", { name: "survivor recorded" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: "sign your survivor record" })).toHaveCount(0);
});

test("v2: sign the contract's own text in QoreX; 'verified on chain by the contract' only from the contract's result", async ({ page }) => {
  await fakeQorex(page, { canSignMessages: true });
  const posted = await stub(page, {
    configured: true,
    record: { status: "recorded", contract: V2, evmTxHash: REC_TX, blockNumber: "11000000", event: { account: EVM, nativeTxHash: "0x" + HASH.toLowerCase(), nonce: "0", index: "1", pqPubkeyHash: "0x" + "99".repeat(32) } },
  });
  await protect(page);
  await expect(page.getByText("The contract checks your post-quantum signature itself, so our server can’t fake it.")).toBeVisible();
  await expect(page.getByText("verified on chain by the contract")).toHaveCount(0);
  await axe(page, "act 3 v2 ready");

  await page.getByRole("button", { name: "sign your survivor record" }).click();
  await expect(page.getByText("verified on chain by the contract", { exact: true })).toBeVisible();
  await expect(page.getByText(REC_TX)).toBeVisible();
  // QoreX was asked to sign exactly the contract's text, as this account, on Diana.
  expect(await page.evaluate(() => (window as any).__signed)).toEqual({ chainId: "qorechain-diana", signer: ADDR, data: MESSAGE });
  expect(posted).toEqual([{ sessionId: "s1", pqSignature: btoa("x".repeat(4627)) }]);
  await page.getByText("what you sign").click();
  await expect(page.getByText(MESSAGE)).toBeVisible();
  await axe(page, "act 3 v2 recorded");
});

test("v2: a contract refusal is shown as a refusal, never as verified", async ({ page }) => {
  await fakeQorex(page, { canSignMessages: true });
  await stub(page, { configured: true, record: { status: "refused", contract: V2, error: "InvalidSignature", args: [] } });
  await protect(page);
  await page.getByRole("button", { name: "sign your survivor record" }).click();
  await expect(page.getByText("refused by the contract")).toBeVisible();
  await expect(page.getByText("InvalidSignature")).toBeVisible();
  await expect(page.getByText("verified on chain by the contract", { exact: true })).toHaveCount(0);
  await axe(page, "act 3 v2 refused");
});

test("v2: a QoreX build without message signing says so plainly; V1 still stands", async ({ page }) => {
  await fakeQorex(page, { canSignMessages: false });
  const posted = await stub(page, { configured: true, record: {} });
  await protect(page);
  await page.getByRole("button", { name: "sign your survivor record" }).click();
  await expect(page.getByText(/doesn't offer message signing \(signArbitrary\) yet/)).toBeVisible();
  expect(posted).toEqual([]);
  await expect(page.getByRole("img", { name: "survivor recorded" })).toBeVisible();
});
