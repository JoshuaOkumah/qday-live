import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// "Is my wallet protected?" — /api/wallet is stubbed with TEST-ONLY data shaped like Diana's replies.

async function axe(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `axe violations on ${where}`).toEqual([]);
}

const ADDR = "qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3";
const REST = "https://api-testnet.qore.host";

function reply(o: { exposed?: boolean; onChain?: boolean; registered?: boolean; possession?: boolean | null; windowOpen?: boolean } = {}) {
  const { exposed = true, onChain = true, registered = true, possession = true, windowOpen = false } = o;
  return {
    address: ADDR,
    network: { name: "diana testnet", chainId: "qorechain-diana", rest: REST },
    checkedAt: "2026-11-29T04:00:00.000Z",
    publicKey: { accountOnChain: onChain, exposed, type: exposed ? "/cosmos.crypto.secp256k1.PubKey" : null },
    pqcKey: registered
      ? { registered: true, algorithm: "dilithium5", keyType: "hybrid", possessionProven: possession, sinceHeight: "10842706" }
      : { registered: false, algorithm: null, keyType: null, possessionProven: null, sinceHeight: null },
    evmWindow: windowOpen ? { open: true, expiryHeight: "11000000", remainingBlocks: "420", remainingTxs: "4" } : { open: false, expiryHeight: null, remainingBlocks: null, remainingTxs: null },
    protected: registered,
    raw: {
      account: { url: `${REST}/cosmos/auth/v1beta1/accounts/${ADDR}`, status: 200, body: { account: { address: ADDR, note: "TEST STUB account reply" } } },
      pqcKey: { url: `${REST}/qorechain/pqc/v1/account/${ADDR}`, status: 200, body: { found: registered, note: "TEST STUB pqc reply" } },
      evmWindow: { url: `${REST}/qorechain/pqc/v1/evm_window/${ADDR}`, status: 200, body: { live: windowOpen, note: "TEST STUB window reply" } },
    },
  };
}

async function openLanding(page: Page, wallet: { status: number; body: unknown }) {
  let calls = 0;
  await page.route("**/api/health", (r) => r.fulfill({ json: { ok: true } }));
  await page.route("**/api/survivors", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/wallet/**", (r) => {
    calls++;
    return r.fulfill({ status: wallet.status, json: wallet.body });
  });
  await page.goto("/");
  return { calls: () => calls };
}

const input = (page: Page) => page.getByRole("textbox", { name: "qor1 address" });
const check = (page: Page) => page.getByRole("button", { name: "check", exact: true });

test("wallet check: a registered key shows three plain answers, raw replies one tap away", async ({ page }) => {
  await openLanding(page, { status: 200, body: reply() });
  await expect(page.getByRole("heading", { name: "is my wallet protected?" })).toBeVisible();
  await input(page).fill(ADDR);
  await check(page).click();
  await expect(page.getByText("second lock registered.")).toBeVisible();
  const answers = page.locator(".walletcheck__answers li");
  await expect(answers.nth(0)).toContainText("public key exposed on chain?");
  await expect(answers.nth(0)).toContainText("yes");
  await expect(answers.nth(1)).toContainText("post-quantum key registered?");
  await expect(answers.nth(1)).toContainText("since block 10842706");
  await expect(answers.nth(1)).toContainText("Proof of possession: proven");
  await expect(answers.nth(2)).toContainText("evm window open now?");
  await expect(answers.nth(2)).toContainText("no");
  await expect(page.getByText("Diana can’t say whose key it is.")).toBeVisible();
  // Raw replies behind the toggle.
  await expect(page.getByText("TEST STUB pqc reply")).toBeHidden();
  await page.getByText("show raw responses").click();
  await expect(page.getByText("TEST STUB pqc reply")).toBeVisible();
  await expect(page.getByRole("link", { name: /api-testnet\.qore\.host\/qorechain\/pqc\/v1\/evm_window/ })).toBeVisible();
  // Not protected → no link to Act 3 here.
  await expect(page.getByRole("button", { name: "protect a wallet in act 3" })).toHaveCount(0);
  await axe(page, "landing wallet check (protected)");
});

test("wallet check: no key registered says so and links to Act 3; an open EVM window is flagged", async ({ page }) => {
  await openLanding(page, { status: 200, body: reply({ registered: false, windowOpen: true }) });
  await input(page).fill(ADDR);
  await check(page).click();
  await expect(page.getByText("no second lock registered yet.")).toBeVisible();
  await expect(page.locator(".walletcheck__answers li").nth(1)).toContainText("could register their own key first");
  await expect(page.locator(".walletcheck__answers li").nth(2)).toContainText("420 blocks, 4 transactions left");
  await axe(page, "landing wallet check (not protected)");
  await page.getByRole("button", { name: "protect a wallet in act 3" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /act 3/ })).toBeVisible();
});

test("wallet check: a bad address is caught before any request; Diana down is an error, never a result", async ({ page }) => {
  const l = await openLanding(page, { status: 502, body: { error: "network-unavailable", message: "Diana didn't answer (TimeoutError)" } });
  await input(page).fill("qor1nope");
  await check(page).click();
  await expect(page.locator(".walletcheck__error").getByText(/That isn['’]t a qor1 account address/)).toBeVisible();
  await expect(input(page)).toHaveAttribute("aria-invalid", "true");
  expect(l.calls()).toBe(0);

  await input(page).fill(ADDR);
  await check(page).click();
  await expect(page.locator(".walletcheck__error").getByText(/Diana didn['’]t answer, so there['’]s no result/)).toBeVisible();
  await expect(page.getByText("second lock registered.")).toHaveCount(0);
  await expect(page.getByText("no second lock registered yet.")).toHaveCount(0);
  expect(l.calls()).toBe(1);
  await axe(page, "landing wallet check (error)");
});

test("wallet check is also in Act 3", async ({ page }) => {
  await openLanding(page, { status: 200, body: reply({ exposed: false, onChain: false, registered: false }) });
  await page.getByRole("button", { name: "start" }).first().click();
  await page.getByRole("button", { name: "3 · protect" }).click();
  await expect(page.getByRole("heading", { name: "is my wallet protected?" })).toBeVisible();
  await input(page).fill(ADDR);
  await check(page).click();
  await expect(page.getByText("no second lock registered yet.")).toBeVisible();
  await expect(page.getByText("Diana has never seen this address.")).toBeVisible();
  // In Act 3 there's nowhere further to send people: a hint instead of the button.
  await expect(page.getByText(/open QoreX and follow its prompt to register your post-quantum key/)).toBeVisible();
});
