import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function expectNoAxeViolations(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
    `axe violations on ${where}`,
  ).toEqual([]);
}

test("act 1: break a tiny wallet end to end, accessible at every step", async ({ page }) => {
  await page.goto("/");
  await expectNoAxeViolations(page, "intro");
  await page.getByRole("button", { name: "start" }).first().click();

  await page.getByRole("button", { name: "create wallet" }).click();
  await expect(page.getByRole("img", { name: "demo coins in wallet: 100" })).toBeVisible();
  await expectNoAxeViolations(page, "act 1 ready");

  await page.getByRole("button", { name: "attack: recover the key" }).click();
  await expect(page.getByText(/recovered the tiny 32-bit key .* matches the owner/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("at real 256-bit size, this search is out of reach for any classical computer")).toBeVisible();

  await page.getByRole("button", { name: "sign forged transfers" }).click();
  await expect(page.getByRole("img", { name: "demo coins in wallet: 0" })).toBeVisible({ timeout: 30_000 });
  // Details live behind the toggle.
  await expect(page.getByText("rejected · ", { exact: false })).toBeHidden();
  const toggle = page.getByRole("button", { name: "show the maths" });
  await toggle.evaluate((el) => el.scrollIntoView({ block: "center" })); // as a reader would scroll; the floating nav covers the bottom edge
  await toggle.click();
  await expect(page.getByText("rejected · ", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "hide the maths" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".caption")).toContainText("Shor's algorithm");
  await expectNoAxeViolations(page, "act 1 drained");

  await expect(page.locator(".stepper__step.is-done")).toHaveText(/break/);
  await expect(page.locator(".stepper [aria-current=step]")).toContainText("break");
  await page.getByRole("button", { name: "next: try it on qorechain" }).click();
  await expect(page.getByRole("heading", { name: "act 2 · try it on qorechain" })).toBeVisible();
});

// ---------- Act 2 (stubbed /api: test-only data, labelled as such) ----------

const HASH = "AB".repeat(32);

function run(over: Record<string, unknown> = {}, cached = false) {
  return {
    cached,
    ageMs: cached ? 120_000 : 50,
    result: {
      id: "test",
      ranAt: "2026-11-28T10:00:00.000Z",
      network: { name: "diana testnet", chainId: "qorechain-diana", rest: "https://api-testnet.qore.host" },
      demo: {
        address: "qor1testdemoaccount000000000000000000000",
        pqcKey: { registered: true, algorithm: "dilithium5", keyType: "hybrid", sinceHeight: "100" },
      },
      attacker: { address: "qor1testattacker0000000000000000000000000" },
      kind: "takeover",
      sent: {
        message: "/qorechain.pqc.v1.MsgRegisterPQCKeyV2",
        from: "qor1testdemoaccount000000000000000000000",
        newKey: "the thief's own ML-DSA-87 key (TEST STUB…)",
        memo: "QDAYLIVE v1 act2 takeover test",
        signatures: "classic secp256k1 only",
        pqSignatureAttached: false,
        bytes: 7500,
      },
      response: { code: 234, codespace: "pqc", raw_log: "TEST STUB: PQC key maintenance needs the hybrid signature", txhash: HASH, height: "0" },
      included: null,
      verdict: "refused",
      pqRelated: true,
      txUrl: null,
      transfer: {
        sent: {
          message: "/cosmos.bank.v1beta1.MsgSend",
          from: "qor1testdemoaccount000000000000000000000",
          to: "qor1testattacker0000000000000000000000000",
          amount: "1 uqor",
          memo: "QDAYLIVE v1 act2 classic-only test",
          signatures: "classic secp256k1 only",
          pqSignatureAttached: false,
          bytes: 200,
        },
        response: { code: 20, codespace: "pqc", raw_log: "TEST STUB: transfer hybrid signature required", txhash: "CD".repeat(32), height: "0" },
        included: null,
        verdict: "refused",
        pqRelated: true,
        txUrl: null,
      },
      ...over,
    },
  };
}

async function openAct2(page: Page, attack: { status: number; body: unknown }, latest: unknown = null) {
  await page.route("**/api/health", (r) => r.fulfill({ json: { ok: true } }));
  await page.route("**/api/act2/latest", (r) => r.fulfill({ json: { latest } }));
  await page.route("**/api/act2/attack", (r) => r.fulfill({ status: attack.status, json: attack.body }));
  await page.goto("/");
  await page.getByRole("button", { name: "start" }).first().click();
  await page.getByRole("button", { name: "2 · try" }).click();
  await expect(page.getByRole("heading", { name: "act 2 · try it on qorechain" })).toBeVisible();
}

test("act 2: the badge appears only after Diana's refusal arrives", async ({ page }) => {
  await openAct2(page, { status: 200, body: run() });
  await expect(page.getByRole("img", { name: "held", exact: true })).toHaveCount(0);
  await expectNoAxeViolations(page, "act 2 idle");

  await page.getByRole("button", { name: "attack: swap lock 2 using lock 1 only" }).click();
  await expect(page.getByText("refused by diana · post-quantum check")).toBeVisible();
  await expect(page.getByRole("img", { name: "held", exact: true })).toBeVisible();
  await expect(page.getByText("TEST STUB: PQC key maintenance needs the hybrid signature")).toBeVisible();
  await expect(page.getByRole("heading", { name: "with a second lock, the thief can't add theirs." })).toBeVisible();
  await expect(page.getByRole("region", { name: "diana's answer" }).locator(".evidence__tx")).toContainText(HASH);
  const sent = page.getByRole("region", { name: "what the thief sent" });
  await expect(sent).toContainText("/qorechain.pqc.v1.MsgRegisterPQCKeyV2");
  await expect(sent).toContainText("not attached");
  // The transfer attempt is in the details: its verdict visible, Diana's raw reply one tap away.
  const transfer = page.getByRole("region", { name: "also tried: a transfer" });
  await expect(transfer).toContainText("refused by diana · code 20");
  await expect(page.getByText("TEST STUB: transfer hybrid signature required")).toBeHidden();
  await transfer.getByText(/0\.000001 QOR to the thief/).click();
  await expect(page.getByText("TEST STUB: transfer hybrid signature required")).toBeVisible();
  await expectNoAxeViolations(page, "act 2 held");
});

test("act 2: the left vault shows the recorded takeover run, labelled, with Diana's replies", async ({ page }) => {
  await openAct2(page, { status: 200, body: run() });
  const left = page.getByRole("region", { name: "no second lock", exact: true });
  await expect(left).toContainText("lock 2 · none registered");
  await expect(page.getByText("lock 2 · thief's key")).toHaveCount(0);

  await page.getByRole("button", { name: "attack: swap lock 2 using lock 1 only" }).click();
  await expect(left).toContainText("lock 2 · thief's key");
  await expect(left).toContainText("recorded run · 29 nov 2026");
  // Diana's verbatim replies from the recorded run (docs/evidence/act2-control-run.json).
  await expect(page.getByText(/classical fallback is disabled: classical fallback not allowed/)).toBeVisible();
  await expect(page.getByRole("link", { name: "A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07" })).toHaveAttribute(
    "href",
    /cosmos\/tx\/v1beta1\/txs\/A2E3C34E/,
  );
  await expect(page.getByText(/PQC key maintenance from a keyed account needs the hybrid signature/)).toBeVisible();
  await expect(page.getByText(/qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt has a registered PQC key and must include/)).toBeVisible();
  // The live (right) result is still the only thing that sets the badge.
  await expect(page.getByRole("img", { name: "held", exact: true })).toBeVisible();
  await expectNoAxeViolations(page, "act 2 with control group");
});

test("act 2: a refusal for another reason does not claim the second lock held", async ({ page }) => {
  await openAct2(page, {
    status: 200,
    body: run({ response: { code: 13, codespace: "sdk", raw_log: "TEST STUB: insufficient fee", txhash: HASH, height: "0" }, pqRelated: false }),
  });
  await page.getByRole("button", { name: "attack: swap lock 2 using lock 1 only" }).click();
  await expect(page.getByText("refused by diana · other reason")).toBeVisible();
  await expect(page.getByRole("img", { name: "held", exact: true })).toHaveCount(0);
});

test("act 2: if Diana accepts, the screen says so", async ({ page }) => {
  const included = { code: 0, codespace: "", raw_log: "", txhash: HASH, height: "123" };
  await openAct2(page, {
    status: 200,
    body: run({
      response: { ...included, height: "0" },
      included,
      verdict: "accepted",
      pqRelated: false,
      txUrl: `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${HASH}`,
    }),
  });
  await page.getByRole("button", { name: "attack: swap lock 2 using lock 1 only" }).click();
  await expect(page.getByText("accepted by diana")).toBeVisible();
  await expect(page.getByRole("img", { name: "held", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: HASH })).toHaveAttribute("href", /cosmos\/tx\/v1beta1\/txs/);
  await expectNoAxeViolations(page, "act 2 accepted");
});

test("act 2: network down shows the grey slot and the last recorded run, labelled", async ({ page }) => {
  await openAct2(page, {
    status: 502,
    body: { error: "network-unavailable", message: "network unavailable: fetch failed", lastKnown: run({}, true) },
  });
  await page.getByRole("button", { name: "attack: swap lock 2 using lock 1 only" }).click();
  // The status pill is visually hidden in the compact phone stage, but still read out.
  await expect(page.getByText("network unavailable", { exact: true })).toBeAttached();
  await expect(page.getByText(/last recorded run · 2 min ago/)).toBeVisible();
  await expect(page.getByRole("img", { name: "held", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "try again" })).toBeVisible();
  await expect(page.getByRole("link", { name: "docs/onchain-evidence.md" })).toHaveAttribute("href", /github\.com\/.+\/onchain-evidence\.md$/);
  await expectNoAxeViolations(page, "act 2 network down");
});

test("act 2: server asleep with no cached result still links to recorded evidence", async ({ page }) => {
  await page.route("**/api/**", (r) => r.abort("connectionrefused"));
  await page.goto("/");
  await page.getByRole("button", { name: "start" }).first().click();
  await page.getByRole("button", { name: "2 · try" }).click();
  await page.getByRole("button", { name: "attack: swap lock 2 using lock 1 only" }).click();
  await expect(page.getByRole("link", { name: "docs/onchain-evidence.md" })).toBeVisible();
  await expect(page.getByRole("img", { name: "held", exact: true })).toHaveCount(0);
  await expectNoAxeViolations(page, "act 2 server unreachable");
});

test("intro: survivors counter shows the chain's number, and nothing when unavailable", async ({ page }) => {
  await page.route("**/api/survivors", (r) =>
    r.fulfill({ json: { registry: "0x5052F70e70b69B88906A9C3870c0b5B06E87f29a", records: 3, wallets: 1, excludedWallets: 1, scannedToBlock: "1", checkedAt: "x" } }),
  );
  await page.goto("/");
  await expect(page.locator(".survivor-count")).toContainText("1 wallet has survived q-day on diana");
  await expect(page.locator(".survivor-count")).toContainText("not counting our own test runs");
  await expectNoAxeViolations(page, "intro with counter");

  await page.unroute("**/api/survivors");
  await page.route("**/api/survivors", (r) => r.fulfill({ status: 503, json: { error: "not-configured" } }));
  await page.reload();
  await expect(page.getByRole("button", { name: "start" }).first()).toBeVisible();
  await expect(page.locator(".survivor-count")).toHaveCount(0);
});

test("act 2: a waking server shows a notice and a labelled past run, never a fake result", async ({ page }) => {
  await page.route("**/api/health", (r) => r.fulfill({ json: { ok: true } }));
  await page.route("**/api/act2/latest", (r) => r.abort("connectionrefused"));
  await page.route("**/api/act2/attack", async (r) => {
    await new Promise((res) => setTimeout(res, 9000));
    await r.fulfill({ json: run() });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "start" }).first().click();
  await page.getByRole("button", { name: "2 · try" }).click();
  await page.getByRole("button", { name: "attack: swap lock 2 using lock 1 only" }).click();

  await expect(page.getByText("waking our server… up to a minute")).toBeVisible({ timeout: 8000 });
  await expect(page.getByText(/last recorded run · \d+ ?(s|min|h|days) ago/)).toBeVisible();
  await expect(page.getByRole("region", { name: "diana's answer" }).locator(".evidence__response")).toContainText("PQC key maintenance from a keyed account needs the hybrid signature");
  await expect(page.getByRole("img", { name: "held", exact: true })).toHaveCount(0);
  await expectNoAxeViolations(page, "act 2 waking");

  await expect(page.getByText("live · just now")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("img", { name: "held", exact: true })).toBeVisible();
});

test("every act says what is real: simulation banner on act 1, live banner on acts 2 and 3", async ({ page }) => {
  await page.route("**/api/**", (r) => r.fulfill({ status: 503, json: { error: "not-configured" } }));
  await page.goto("/");
  await expect(page.locator(".actbanner")).toHaveCount(0);
  await page.getByRole("button", { name: "start" }).first().click();
  await expect(page.locator(".actbanner--sim")).toHaveText("local simulation · toy key");
  await page.getByRole("button", { name: "2 · try" }).click();
  await expect(page.locator(".actbanner--live")).toHaveText("live · diana testnet");
  await page.getByRole("button", { name: "3 · protect" }).click();
  await expect(page.locator(".actbanner--live")).toHaveText("live · diana testnet");
  await expectNoAxeViolations(page, "act 3 with banner");
});

test("the opening screen wakes the server: /api/health is requested on first load", async ({ page }) => {
  let pinged = 0;
  await page.route("**/api/health", (r) => {
    pinged++;
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "start" }).first()).toBeVisible();
  await expect.poll(() => pinged).toBeGreaterThan(0);
});

test("landing: first screen fits without scrolling; sections, proof links and the second start work", async ({ page }) => {
  await page.route("**/api/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.goto("/");
  const vh = page.viewportSize()!.height;
  for (const loc of [
    page.getByRole("region", { name: "classic wallet" }),
    page.getByRole("region", { name: "qorechain wallet" }),
    page.getByRole("heading", { level: 1, name: "watch a wallet get broken. then watch qorechain stop it." }),
    page.getByRole("button", { name: "start" }).first(),
    page.getByText("takes 2 minutes · no wallet needed until act 3").first(),
  ]) {
    const box = (await loc.boundingBox())!;
    expect(box.y + box.height, "above the fold").toBeLessThanOrEqual(vh);
  }
  for (const h of ["what is q-day?", "how it works", "what’s real", "proof"]) {
    await expect(page.getByRole("heading", { level: 2, name: h })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: /F699BE1BF3/ })).toHaveAttribute("href", /cosmos\/tx\/v1beta1\/txs\/F699BE1B/);
  await expect(page.getByRole("link", { name: "docs/onchain-evidence.md" })).toHaveAttribute("href", /onchain-evidence\.md$/);
  await expect(page.getByText("made by Joshua, student at FUTO")).toBeVisible();
  await expectNoAxeViolations(page, "landing");
  await page.getByRole("button", { name: "start" }).last().click();
  await expect(page.getByRole("heading", { name: "act 1 · break a wallet" })).toBeVisible();
});

test("act 2 details state the EVM window limit honestly", async ({ page }) => {
  await page.route("**/api/**", (r) => r.fulfill({ status: 503, json: {} }));
  await page.goto("/");
  await page.getByRole("button", { name: "start" }).first().click();
  await page.locator("nav[aria-label='acts']").getByRole("button", { name: "2 · try" }).click();
  await page.getByText("how this test works").click();
  await expect(page.getByText(/EVM side still accepts the classic key while an/)).toBeVisible();
  await expect(page.getByText(/so keep windows short/)).toBeVisible();
});
