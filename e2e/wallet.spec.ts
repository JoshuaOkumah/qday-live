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

async function openLanding(page: Page, wallet: { status: number; body: unknown }, path = "/") {
  const requested: string[] = [];
  await page.route("**/api/health", (r) => r.fulfill({ json: { ok: true } }));
  await page.route("**/api/survivors", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/api/wallet/**", (r) => {
    requested.push(new URL(r.request().url()).pathname);
    return r.fulfill({ status: wallet.status, json: wallet.body });
  });
  await page.goto(path);
  return { calls: () => requested.length, requested };
}

const input = (page: Page) => page.getByRole("textbox", { name: "qor1 address" });
const check = (page: Page) => page.getByRole("button", { name: "check", exact: true });
const verdict = (page: Page) => page.locator(".walletcheck__verdict");
const fixButton = (page: Page) => page.getByRole("button", { name: "add your second lock" });

test("wallet check · protected: plain verdict, three answers, raw replies one tap away, URL becomes shareable", async ({ page }) => {
  await openLanding(page, { status: 200, body: reply() });
  await expect(page.getByRole("heading", { name: "is my wallet protected?" })).toBeVisible();
  await input(page).fill(ADDR);
  await check(page).click();
  await expect(verdict(page)).toHaveText("protected: this account has its own second lock (ML-DSA-87).");
  await expect(verdict(page)).toHaveAttribute("data-verdict", "protected");
  const answers = page.locator(".walletcheck__answers li");
  await expect(answers.nth(0)).toContainText("public key exposed on chain?");
  await expect(answers.nth(0)).toContainText("yes");
  await expect(answers.nth(1)).toContainText("post-quantum key registered?");
  await expect(answers.nth(1)).toContainText("since block 10842706");
  await expect(answers.nth(1)).toContainText("Proof of possession: proven");
  await expect(answers.nth(2)).toContainText("evm window open now?");
  await expect(answers.nth(2)).toContainText("no");
  // The honest note stays: Diana can't say whose key it is.
  await expect(page.getByText("Diana can’t say whose key it is.")).toBeVisible();
  await expect(page.getByText("TEST STUB pqc reply")).toBeHidden();
  await page.getByText("show raw responses").click();
  await expect(page.getByText("TEST STUB pqc reply")).toBeVisible();
  await expect(page.getByRole("link", { name: /api-testnet\.qore\.host\/qorechain\/pqc\/v1\/evm_window/ })).toBeVisible();
  // Protected: no fix offered.
  await expect(fixButton(page)).toHaveCount(0);
  // The page URL now carries the address.
  expect(new URL(page.url()).searchParams.get("a")).toBe(ADDR);
  await axe(page, "landing wallet check (protected)");
});

test("wallet check · at risk: says 'could', keeps the honest note, offers one fix that goes to Act 3", async ({ page }) => {
  await openLanding(page, { status: 200, body: reply({ registered: false, windowOpen: true }) });
  await input(page).fill(ADDR);
  await check(page).click();
  await expect(verdict(page)).toHaveText(
    "at risk: anyone holding this account’s classic key could register their own second lock and take it over.",
  );
  await expect(verdict(page)).toHaveAttribute("data-verdict", "at-risk");
  await expect(page.locator(".walletcheck__answers li").nth(1)).toContainText("could register their own key first");
  await expect(page.locator(".walletcheck__answers li").nth(2)).toContainText("420 blocks, 4 transactions left");
  await expect(page.getByText(/whoever registers the second lock first owns it/)).toBeVisible();
  await axe(page, "landing wallet check (at risk)");
  await fixButton(page).click();
  await expect(page.getByRole("heading", { level: 1, name: /act 3/ })).toBeVisible();
});

test("wallet check · never signed: says exactly that, no guess", async ({ page }) => {
  await openLanding(page, { status: 200, body: reply({ registered: false, exposed: false, onChain: true }) });
  await input(page).fill(ADDR);
  await check(page).click();
  await expect(verdict(page)).toHaveAttribute("data-verdict", "not-signed");
  await expect(verdict(page)).toContainText("not signed yet: this account exists on Diana but has never signed a transaction");
  await expect(verdict(page)).not.toContainText("at risk");
  await axe(page, "landing wallet check (not signed)");
});

test("wallet check · unknown address: says Diana has no record, no guess", async ({ page }) => {
  await openLanding(page, { status: 200, body: reply({ registered: false, exposed: false, onChain: false }) });
  await input(page).fill(ADDR);
  await check(page).click();
  await expect(verdict(page)).toHaveAttribute("data-verdict", "unknown");
  await expect(verdict(page)).toHaveText("unknown: Diana has no record of this address, so there’s nothing to judge yet.");
  await expect(page.getByText("Diana has never seen this address.")).toBeVisible();
});

test("wallet check · ?a= on load runs the check straight away", async ({ page }) => {
  const l = await openLanding(page, { status: 200, body: reply() }, `/?a=${ADDR}`);
  await expect(verdict(page)).toHaveAttribute("data-verdict", "protected");
  await expect(input(page)).toHaveValue(ADDR);
  await expect(verdict(page)).toBeInViewport();
  expect(l.requested).toEqual([`/api/wallet/${ADDR}`]);
  await axe(page, "landing wallet check (opened from a shared link)");
});

test("wallet check · a bad ?a= is caught before any request", async ({ page }) => {
  const l = await openLanding(page, { status: 200, body: reply() }, "/?a=qor1nope");
  await expect(page.locator(".walletcheck__error").getByText(/That isn['’]t a qor1 account address/)).toBeVisible();
  await expect(input(page)).toHaveValue("qor1nope");
  expect(l.calls()).toBe(0);
});

test("wallet check · copy link copies the shareable ?a= link", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openLanding(page, { status: 200, body: reply() });
  await input(page).fill(ADDR);
  await check(page).click();
  await page.getByRole("button", { name: "copy link" }).click();
  await expect(page.getByRole("status").filter({ hasText: "link copied" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${new URL(baseURL!).origin}/?a=${ADDR}`);
});

test("wallet check · copy link falls back to a selectable link when the clipboard is blocked", async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) } });
  });
  await openLanding(page, { status: 200, body: reply() });
  await input(page).fill(ADDR);
  await check(page).click();
  await page.getByRole("button", { name: "copy link" }).click();
  await expect(page.getByText("copy this link:")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "shareable link" })).toHaveValue(`${new URL(baseURL!).origin}/?a=${ADDR}`);
  await axe(page, "landing wallet check (manual copy)");
});

test("wallet check · a bad address is caught before any request; Diana down is an error, never a result", async ({ page }) => {
  const l = await openLanding(page, { status: 502, body: { error: "network-unavailable", message: "Diana didn't answer (TimeoutError)" } });
  await input(page).fill("qor1nope");
  await check(page).click();
  await expect(page.locator(".walletcheck__error").getByText(/That isn['’]t a qor1 account address/)).toBeVisible();
  await expect(input(page)).toHaveAttribute("aria-invalid", "true");
  expect(l.calls()).toBe(0);

  await input(page).fill(ADDR);
  await check(page).click();
  await expect(page.locator(".walletcheck__error").getByText(/Diana didn['’]t answer, so there['’]s no result/)).toBeVisible();
  await expect(verdict(page)).toHaveCount(0);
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
  await expect(verdict(page)).toHaveAttribute("data-verdict", "unknown");
  await expect(page.getByText("Diana has never seen this address.")).toBeVisible();
  // In Act 3 there's nowhere further to send people: a hint instead of the button.
  await expect(fixButton(page)).toHaveCount(0);
  await expect(page.getByText(/open QoreX and follow its prompt to register your post-quantum key/)).toBeVisible();
});
