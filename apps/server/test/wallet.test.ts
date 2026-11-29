import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { createWalletChecker, isQorAddress, type FetchLike } from "../src/wallet/check.js";

const REST = "https://rest.test";
const ADDR = "qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3";

/** GET a path from the app on a random local port. */
async function get(app: Express, path: string): Promise<{ status: number; body: any }> {
  const server = app.listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    return { status: res.status, body: await res.json() };
  } finally {
    server.close();
  }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A fake Diana: replies per path; records what was asked. */
function fakeDiana(replies: Partial<Record<"account" | "pqc" | "window", Response | Error>>) {
  const asked: string[] = [];
  const fetchImpl: FetchLike = async (url) => {
    asked.push(url);
    const key = url.includes("/evm_window/") ? "window" : url.includes("/pqc/v1/account/") ? "pqc" : "account";
    const r = replies[key];
    if (r instanceof Error) throw r;
    return (r ?? json(404, { code: 5 })).clone();
  };
  return { fetchImpl, asked };
}

const NEVER_SEEN = {
  account: json(404, { code: 5, message: `account ${ADDR} not found`, details: [] }),
  pqc: json(200, { found: false, account: null }),
  window: json(200, { found: false, live: false, opened_height: "0", expiry_height: "0" }),
};

const PROTECTED = {
  account: json(200, { account: { address: ADDR, pub_key: { "@type": "/cosmos.crypto.secp256k1.PubKey", key: "Ag==" }, account_number: "1", sequence: "6" } }),
  pqc: json(200, { found: true, account: { algorithm_name: "dilithium5", key_type: "hybrid", possession_proven: true, created_at_height: "10842706" } }),
  window: json(200, { found: true, live: true, expiry_height: "11000000", remaining_blocks: "420", remaining_txs: "4" }),
};

test("only qor1 account addresses are accepted", () => {
  assert.equal(isQorAddress(ADDR), true);
  assert.equal(isQorAddress("cosmos1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3"), false);
  assert.equal(isQorAddress("qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj4"), false); // bad checksum
  assert.equal(isQorAddress("qor1xyz"), false);
  assert.equal(isQorAddress(""), false);
});

test("an address the chain has never seen: nothing exposed, no second lock, no window", async () => {
  const d = fakeDiana(NEVER_SEEN);
  const r = await createWalletChecker({ rest: REST, chainId: "qorechain-diana", fetchImpl: d.fetchImpl }).check(ADDR);
  assert.deepEqual(r.publicKey, { accountOnChain: false, exposed: false, type: null });
  assert.equal(r.pqcKey.registered, false);
  assert.equal(r.pqcKey.possessionProven, null);
  assert.equal(r.evmWindow.open, false);
  assert.equal(r.protected, false);
  // The three reads, and nothing else (no signing, no broadcast).
  assert.deepEqual(d.asked, [
    `${REST}/cosmos/auth/v1beta1/accounts/${ADDR}`,
    `${REST}/qorechain/pqc/v1/account/${ADDR}`,
    `${REST}/qorechain/pqc/v1/evm_window/${ADDR}`,
  ]);
  assert.equal(r.raw.account.status, 404);
});

test("a registered key with possession proven, public key exposed, window open", async () => {
  const d = fakeDiana(PROTECTED);
  const r = await createWalletChecker({ rest: REST, chainId: "qorechain-diana", fetchImpl: d.fetchImpl }).check(ADDR);
  assert.deepEqual(r.publicKey, { accountOnChain: true, exposed: true, type: "/cosmos.crypto.secp256k1.PubKey" });
  assert.deepEqual(r.pqcKey, { registered: true, algorithm: "dilithium5", keyType: "hybrid", possessionProven: true, sinceHeight: "10842706" });
  assert.deepEqual(r.evmWindow, { open: true, expiryHeight: "11000000", remainingBlocks: "420", remainingTxs: "4" });
  assert.equal(r.protected, true);
  assert.deepEqual((r.raw.pqcKey.body as { found: boolean }).found, true);
});

test("an account that exists but never signed has no exposed key; a missing possession field stays unknown", async () => {
  const d = fakeDiana({
    account: json(200, { account: { address: ADDR, pub_key: null, account_number: "2", sequence: "0" } }),
    pqc: json(200, { found: true, account: { algorithm_name: "dilithium5", key_type: "hybrid", created_at_height: "5" } }),
    window: json(200, { found: true, live: false }),
  });
  const r = await createWalletChecker({ rest: REST, chainId: "qorechain-diana", fetchImpl: d.fetchImpl }).check(ADDR);
  assert.deepEqual(r.publicKey, { accountOnChain: true, exposed: false, type: null });
  assert.equal(r.pqcKey.possessionProven, null);
  assert.equal(r.evmWindow.open, false);
});

test("Diana down or answering 5xx is an error, never a guess", async () => {
  for (const replies of [{ ...NEVER_SEEN, pqc: new TypeError("fetch failed") }, { ...NEVER_SEEN, window: json(503, {}) }]) {
    const c = createWalletChecker({ rest: REST, chainId: "qorechain-diana", fetchImpl: fakeDiana(replies).fetchImpl });
    await assert.rejects(c.check(ADDR), { code: "network-unavailable" });
  }
});

test("repeat checks within the cache window reuse the reply", async () => {
  const d = fakeDiana(PROTECTED);
  let t = 0;
  const c = createWalletChecker({ rest: REST, chainId: "qorechain-diana", fetchImpl: d.fetchImpl, now: () => t });
  await c.check(ADDR);
  t = 10_000;
  await c.check(ADDR);
  assert.equal(d.asked.length, 3);
  t = 20_000;
  await c.check(ADDR);
  assert.equal(d.asked.length, 6);
});

test("GET /api/wallet/:address: 200 with the answers, 400 for a bad address, 502 when Diana is down", async () => {
  const ok = createApp({ wallet: createWalletChecker({ rest: REST, chainId: "qorechain-diana", fetchImpl: fakeDiana(PROTECTED).fetchImpl }) });
  const r = await get(ok, `/api/wallet/${ADDR}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.protected, true);
  assert.equal(r.body.raw.evmWindow.body.live, true);

  const bad = await get(ok, "/api/wallet/not-an-address");
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, "bad-address");

  const down = createApp({
    wallet: createWalletChecker({ rest: REST, chainId: "qorechain-diana", fetchImpl: fakeDiana({ account: new TypeError("fetch failed") }).fetchImpl }),
  });
  const d = await get(down, `/api/wallet/${ADDR}`);
  assert.equal(d.status, 502);
  assert.equal(d.body.error, "network-unavailable");

  const none = await get(createApp(), `/api/wallet/${ADDR}`);
  assert.equal(none.status, 503);
});
