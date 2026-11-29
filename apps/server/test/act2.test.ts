import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createAct2Service, Act2Error, type Act2Deps } from "../src/act2/service.js";
import { NetworkError, type DianaClient, type TxResponse } from "../src/diana.js";
import type { Act2Config } from "../src/config.js";
import { createApp } from "../src/app.js";
import { generatePqcRecoveryCode } from "@qorechain/sdk";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ATTACKER = "qor1akrult2udv80u6qmtr6wr5e0w74nchl6qh5q4h";

const baseConfig: Act2Config = {
  demoPrivateKey: `0x${"11".repeat(32)}`,
  attackerAddress: ATTACKER,
  gasLimit: 200_000,
  feeUqor: "20000",
  reuseMs: 60_000,
  thiefRecoveryCode: generatePqcRecoveryCode(),
  takeoverFeeUqor: "100000",
  takeoverGasLimit: 800_000,
};

const tx = (over: Partial<TxResponse> = {}): TxResponse => ({
  code: 0,
  codespace: "",
  raw_log: "",
  txhash: "AB".repeat(32),
  height: "0",
  ...over,
});

function fakeDiana(over: Partial<DianaClient> = {}) {
  const calls = { broadcast: 0, getTx: 0 };
  const diana: DianaClient = {
    getAccount: async () => ({ accountNumber: 1n, sequence: 0n }),
    getBalanceUqor: async () => 1_000_000n,
    getPqcAccount: async () => ({ found: true, algorithmName: "dilithium5", keyType: "hybrid", createdAtHeight: "100" }),
    broadcastSync: async () => tx({ code: 4, codespace: "pqc", raw_log: "hybrid signature required: missing PQC signature" }),
    getTx: async () => undefined,
    ...over,
  };
  const wrapped: DianaClient = {
    ...diana,
    broadcastSync: (b) => (calls.broadcast++, diana.broadcastSync(b)),
    getTx: (h) => (calls.getTx++, diana.getTx(h)),
  };
  return { diana: wrapped, calls };
}

function service(diana: DianaClient, config: Partial<Act2Config> = {}, extra: Partial<Act2Deps> = {}) {
  let t = Date.parse("2026-11-28T10:00:00Z");
  const clock = { advance: (ms: number) => (t += ms) };
  const svc = createAct2Service({
    config: { ...baseConfig, ...config },
    chainId: "qorechain-diana",
    rest: "https://api-testnet.qore.host",
    diana,
    now: () => t,
    sleep: async () => {},
    inclusionPolls: 3,
    ...extra,
  });
  return { svc, clock };
}

test("a chain refusal is reported verbatim, flagged as PQ-related, and not polled", async () => {
  const { diana, calls } = fakeDiana();
  const { svc } = service(diana);
  const { result, cached } = await svc.attack();
  assert.equal(cached, false);
  assert.equal(result.verdict, "refused");
  assert.equal(result.pqRelated, true);
  assert.equal(result.response.raw_log, "hybrid signature required: missing PQC signature");
  assert.equal(result.response.code, 4);
  assert.equal(result.sent.pqSignatureAttached, false);
  assert.equal(result.txUrl, null);
  assert.equal(calls.getTx, 0);
});

test("the headline is the takeover attempt; the classic-only transfer follows, each with Diana's own answer", async () => {
  const seen: number[] = [];
  const { diana, calls } = fakeDiana({
    broadcastSync: async (b) => {
      seen.push(b.length);
      return seen.length === 1
        ? tx({ code: 234, codespace: "pqc", raw_log: "PQC key maintenance from a keyed account needs the hybrid signature" })
        : tx({ code: 20, codespace: "pqc", raw_log: "hybrid PQC signature required" });
    },
  });
  const { result } = await service(diana).svc.attack();
  assert.equal(result.kind, "takeover");
  assert.equal(calls.broadcast, 2);
  // 1. takeover: a key registration (carries a 2.6 KB ML-DSA-87 key), classic signature only
  assert.equal(result.sent.message, "/qorechain.pqc.v1.MsgRegisterPQCKeyV2");
  assert.equal(result.sent.signatures, "classic secp256k1 only");
  assert.match(result.sent.newKey, /thief's own ML-DSA-87 key/);
  assert.ok(seen[0]! > 2000, "registration tx carries the new public key");
  assert.equal(result.response.code, 234);
  assert.equal(result.verdict, "refused");
  assert.equal(result.pqRelated, true);
  // 2. transfer, in the details
  assert.equal(result.transfer?.sent.message, "/cosmos.bank.v1beta1.MsgSend");
  assert.equal(result.transfer?.response.code, 20);
  assert.equal(result.transfer?.pqRelated, true);
});

test("without the thief's recovery code Act 2 is not configured, and nothing is broadcast", async () => {
  const { diana, calls } = fakeDiana();
  await assert.rejects(service(diana, { thiefRecoveryCode: undefined }).svc.attack(), (e) => e instanceof Act2Error && e.code === "not-configured");
  assert.equal(calls.broadcast, 0);
});

test("a cached result from before the takeover attempt is never shown as one", async () => {
  const dir = await mkdtemp(join(tmpdir(), "act2-"));
  const file = join(dir, "latest.json");
  await writeFile(file, JSON.stringify({ id: "old", ranAt: "2026-11-28T09:59:00Z", response: { code: 20 } }));
  const { diana } = fakeDiana();
  assert.equal(await service(diana, { cacheFile: file }).svc.latest(), undefined);
});

test("a refusal for an unrelated reason is NOT flagged as a post-quantum refusal", async () => {
  const { diana } = fakeDiana({
    broadcastSync: async () => tx({ code: 13, codespace: "sdk", raw_log: "insufficient fee" }),
  });
  const { result } = (await service(diana).svc.attack());
  assert.equal(result.verdict, "refused");
  assert.equal(result.pqRelated, false);
});

test("if Diana accepts the classic-only tx, that is reported honestly with the chain link", async () => {
  const { diana } = fakeDiana({
    broadcastSync: async () => tx(),
    getTx: async () => tx({ height: "123" }),
  });
  const { result } = await service(diana).svc.attack();
  assert.equal(result.verdict, "accepted");
  assert.equal(result.pqRelated, false);
  assert.equal(result.included?.height, "123");
  assert.equal(result.txUrl, `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${"AB".repeat(32)}`);
});

test("CheckTx pass but rejected in the block counts as refused", async () => {
  const { diana } = fakeDiana({
    broadcastSync: async () => tx(),
    getTx: async () => tx({ code: 4, height: "9", raw_log: "pqc: hybrid signature missing" }),
  });
  const { result } = await service(diana).svc.attack();
  assert.equal(result.verdict, "refused");
  assert.equal(result.pqRelated, true);
});

test("CheckTx pass but not found in time is 'pending', never a guess", async () => {
  const { diana, calls } = fakeDiana({ broadcastSync: async () => tx() });
  const { result } = await service(diana).svc.attack();
  assert.equal(result.verdict, "pending");
  assert.equal(result.included, null);
  assert.equal(calls.getTx, 6); // 3 polls for each attempt
});

test("preconditions fail before anything is broadcast", async (t) => {
  const cases: Array<[string, Partial<DianaClient>, Partial<Act2Config>, Act2Error["code"]]> = [
    ["no key configured", {}, { demoPrivateKey: undefined }, "not-configured"],
    ["no PQC key", { getPqcAccount: async () => ({ found: false }) }, {}, "pqc-key-missing"],
    ["unfunded", { getBalanceUqor: async () => 100n }, {}, "demo-account-unfunded"],
    ["account missing", { getAccount: async () => undefined }, {}, "demo-account-missing"],
    ["network down", { getPqcAccount: async () => { throw new NetworkError("fetch failed"); } }, {}, "network-unavailable"],
  ];
  for (const [name, over, cfg, code] of cases) {
    await t.test(name, async () => {
      const { diana, calls } = fakeDiana(over);
      await assert.rejects(service(diana, cfg).svc.attack(), (e) => e instanceof Act2Error && e.code === code);
      assert.equal(calls.broadcast, 0);
    });
  }
});

test("a stale nonce is retried once, other answers are final", async () => {
  let n = 0;
  const { diana, calls } = fakeDiana({
    broadcastSync: async () =>
      ++n === 1 ? tx({ code: 32, codespace: "sdk", raw_log: "account sequence mismatch" }) : tx({ code: 4, raw_log: "pqc required" }),
  });
  const { result } = await service(diana).svc.attack();
  assert.equal(calls.broadcast, 3); // takeover twice (stale nonce, then final), transfer once
  assert.equal(result.response.raw_log, "pqc required");
});

test("a recent real result is reused with its age; concurrent visitors share one broadcast", async () => {
  const { diana, calls } = fakeDiana();
  const { svc, clock } = service(diana);
  const [a, b] = await Promise.all([svc.attack(), svc.attack()]);
  assert.equal(calls.broadcast, 2); // one run = takeover + transfer
  assert.equal(a.result.id, b.result.id);

  clock.advance(30_000);
  const reused = await svc.attack();
  assert.equal(reused.cached, true);
  assert.equal(reused.ageMs, 30_000);
  assert.equal(reused.result.id, a.result.id);
  assert.equal(calls.broadcast, 2);

  clock.advance(31_000);
  const fresh = await svc.attack();
  assert.equal(fresh.cached, false);
  assert.equal(calls.broadcast, 4);
});

test("HTTP: attack returns the result, errors carry the last real result, and visitors are rate limited", async () => {
  let down = false;
  const { diana } = fakeDiana({
    getPqcAccount: async () => {
      if (down) throw new NetworkError("fetch failed");
      return { found: true, algorithmName: "dilithium5" };
    },
  });
  const { svc, clock } = service(diana);
  const server = createApp({ act2: svc, act2PerMinute: 2 }).listen(0);
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const first = await fetch(`${url}/api/act2/attack`, { method: "POST" });
    assert.equal(first.status, 200);
    const body = (await first.json()) as { result: { verdict: string } };
    assert.equal(body.result.verdict, "refused");

    down = true;
    clock.advance(120_000);
    const second = await fetch(`${url}/api/act2/attack`, { method: "POST" });
    assert.equal(second.status, 502);
    const err = (await second.json()) as { error: string; lastKnown: { cached: boolean } | null };
    assert.equal(err.error, "network-unavailable");
    assert.equal(err.lastKnown?.cached, true);

    const third = await fetch(`${url}/api/act2/attack`, { method: "POST" });
    assert.equal(third.status, 429);

    const latest = (await (await fetch(`${url}/api/act2/latest`)).json()) as { latest: unknown };
    assert.ok(latest.latest);
  } finally {
    server.close();
  }
});

test("HTTP: Act 2 not configured is a clear 503", async () => {
  const server = createApp().listen(0);
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const res = await fetch(`${url}/api/act2/attack`, { method: "POST" });
    assert.equal(res.status, 503);
    assert.equal(((await res.json()) as { error: string }).error, "not-configured");
  } finally {
    server.close();
  }
});
