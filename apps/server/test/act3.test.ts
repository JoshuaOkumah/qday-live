import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import type { InspectedTransaction } from "@qorechain/qoresign/network";
import { protectionChecks, isProtected } from "../src/act3/checks.js";
import { createAct3Service, Act3Error } from "../src/act3/service.js";
import { memorySessions, memoFor } from "../src/act3/sessions.js";
import { jsonSurvivorStore } from "../src/act3/store.js";
import { notConfiguredRecorder, type SurvivorRecorder } from "../src/act3/recorder.js";
import { createApp } from "../src/app.js";

const ME = "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s";
const ME_EVM = "0x135e5891e4d7d1fc31F40B069361920F858a1cc2";
const OTHER = "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv";
const HASH = "AB".repeat(32);

const send = (from = ME, to = ME, amount = "1") =>
  Buffer.from(MsgSend.encode(MsgSend.fromPartial({ fromAddress: from, toAddress: to, amount: [{ denom: "uqor", amount }] })).finish()).toString(
    "base64",
  );

function hybridTx(nonce: string, over: Partial<InspectedTransaction> = {}): InspectedTransaction {
  return {
    txhash: HASH,
    chainId: "qorechain-diana",
    height: 123n,
    code: 0,
    codespace: "",
    memo: memoFor(nonce),
    messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: send() }],
    signer: { address: ME, keyType: "secp256k1" as never, publicKey: "", sequence: 1n },
    fee: { amount: [], gasLimit: 400000n },
    pqLayer: { present: true, count: 1, algorithmId: 1, verified: true, signBytesVersion: "v2" as never },
    tier: "pqc",
    ...over,
  };
}

/* ---------- checks ---------- */

test("a hybrid self-send with the session memo passes every check", () => {
  const checks = protectionChecks(hybridTx("n1"), "n1");
  assert.equal(isProtected(checks), true);
  assert.deepEqual(
    checks.map((c) => c.id),
    ["included", "pq-present", "pq-verified", "tier", "memo", "self-send"],
  );
});

test("each rule can fail on its own", async (t) => {
  const cases: Array<[string, Partial<InspectedTransaction>, string]> = [
    ["failed tx", { code: 5, codespace: "sdk" }, "included"],
    ["no PQ layer", { pqLayer: { present: false, count: 0 }, tier: "shake" }, "pq-present"],
    ["unverified PQ layer", { pqLayer: { present: true, count: 1, verified: false, reason: "key mismatch" } }, "pq-verified"],
    ["enrollment tier", { tier: "enrollment" }, "tier"],
    ["other session's memo", { memo: memoFor("someone-else") }, "memo"],
    ["send to someone else", { messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: send(ME, OTHER) }] }, "self-send"],
    ["more than 1 uqor", { messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: send(ME, ME, "2") }] }, "self-send"],
    ["not a MsgSend", { messages: [{ typeUrl: "/qorechain.pqc.v1.MsgOpenEVMWindow", value: "" }] }, "self-send"],
  ];
  for (const [name, over, failing] of cases) {
    await t.test(name, () => {
      const checks = protectionChecks(hybridTx("n1", over), "n1");
      assert.equal(isProtected(checks), false);
      assert.equal(checks.find((c) => c.id === failing)!.pass, false);
    });
  }
});

/* ---------- service ---------- */

function setup(opts: { recorder?: SurvivorRecorder; tx?: (nonce: string) => InspectedTransaction | undefined } = {}) {
  const sessions = memorySessions();
  let nonce = "";
  const svc = createAct3Service({
    sessions,
    inspect: async () => (opts.tx ? opts.tx(nonce) : hybridTx(nonce)),
    recorder: opts.recorder ?? notConfiguredRecorder,
    store: jsonSurvivorStore(),
    rest: "https://api-testnet.qore.host",
  });
  const session = () => {
    const s = svc.createSession();
    nonce = s.nonce;
    return s;
  };
  return { svc, session };
}

function fakeRecorder(behaviour: () => Promise<void> = async () => {}) {
  const calls: unknown[] = [];
  const recorder: SurvivorRecorder = {
    configured: true,
    contract: "0x00000000000000000000000000000000000000aa",
    async record(s) {
      calls.push(s);
      await behaviour();
      return { evmTxHash: "0xevm", alreadyRecorded: false, windowTxHash: "WINDOW" };
    },
  };
  return { recorder, calls };
}

test("protected tx is recorded only after the recorder returns", async () => {
  const { recorder, calls } = fakeRecorder();
  const { svc, session } = setup({ recorder });
  const s = session();
  assert.equal(s.memo, `QDAYLIVE v1 ${s.nonce}`);

  const r = await svc.verify(s.sessionId, HASH.toLowerCase());
  assert.equal(r.protected, true);
  assert.notEqual(r.survivor!.recording.status, "recorded");
  assert.equal(r.survivor!.evmAddress.toLowerCase(), ME_EVM.toLowerCase());

  await svc.idle();
  const done = svc.survivor(HASH);
  assert.equal(done.recording.status, "recorded");
  assert.equal(done.recording.evmTxHash, "0xevm");
  assert.equal(calls.length, 1);

  // Verifying again is idempotent: no second record.
  await svc.verify(s.sessionId, HASH);
  await svc.idle();
  assert.equal(calls.length, 1);
});

test("a recording failure keeps 'protected', says failed, and retry can fix it", async () => {
  let fail = true;
  const { recorder } = fakeRecorder(async () => {
    if (fail) throw new Error("window open refused");
  });
  const { svc, session } = setup({ recorder });
  const r = await svc.verify(session().sessionId, HASH);
  assert.equal(r.protected, true);
  await svc.idle();
  assert.equal(svc.survivor(HASH).recording.status, "failed");
  assert.match(svc.survivor(HASH).recording.error!, /window open refused/);
  assert.equal(svc.survivor(HASH).recording.evmTxHash, undefined);

  fail = false;
  svc.retry(HASH);
  await svc.idle();
  assert.equal(svc.survivor(HASH).recording.status, "recorded");
});

test("without a configured recorder the survivor is 'not-configured', never 'recorded'", async () => {
  const { svc, session } = setup();
  const r = await svc.verify(session().sessionId, HASH);
  assert.equal(r.protected, true);
  assert.equal(r.survivor!.recording.status, "not-configured");
});

test("an unprotected tx creates no survivor and binds nothing", async () => {
  const { recorder, calls } = fakeRecorder();
  const { svc, session } = setup({ recorder, tx: (n) => hybridTx(n, { pqLayer: { present: false, count: 0 }, tier: "shake" }) });
  const r = await svc.verify(session().sessionId, HASH);
  assert.equal(r.protected, false);
  assert.equal(r.survivor, null);
  await svc.idle();
  assert.equal(calls.length, 0);
});

test("session rules: expired/unknown, one protected tx per session, tx not found, bad input", async () => {
  const { svc, session } = setup();
  await assert.rejects(svc.verify("nope", HASH), (e) => e instanceof Act3Error && e.code === "session-expired");
  await assert.rejects(svc.verify("x", "not-a-hash"), (e) => e instanceof Act3Error && e.code === "bad-request");

  const s = session();
  await svc.verify(s.sessionId, HASH);
  await assert.rejects(svc.verify(s.sessionId, "CD".repeat(32)), (e) => e instanceof Act3Error && e.code === "session-used");

  const missing = setup({ tx: () => undefined });
  await assert.rejects(missing.svc.verify(missing.session().sessionId, HASH), (e) => e instanceof Act3Error && e.code === "tx-not-found");
});

test("HTTP: session, verify, survivor status and list", async () => {
  const { recorder } = fakeRecorder();
  // The fake chain answers with the nonce of the session the HTTP client creates.
  const sessions = memorySessions();
  let nonce = "";
  const act3 = createAct3Service({
    sessions,
    inspect: async () => hybridTx(nonce),
    recorder,
    store: jsonSurvivorStore(),
    rest: "https://api-testnet.qore.host",
  });
  const stats = { get: async () => ({ registry: "0xaa", records: 3, wallets: 1, excludedWallets: 1, scannedToBlock: "1", checkedAt: "x" }) };
  const server = createApp({ act3, stats }).listen(0);
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = (p: string, body?: unknown) =>
      fetch(url + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });

    const s = (await (await post("/api/sessions")).json()) as { sessionId: string; nonce: string; memo: string };
    nonce = s.nonce;
    const v = await post("/api/act3/verify", { sessionId: s.sessionId, txHash: HASH });
    assert.equal(v.status, 200);
    const body = (await v.json()) as { protected: boolean; checks: unknown[]; tx: { height: string } };
    assert.equal(body.protected, true);
    assert.equal(body.checks.length, 6);
    assert.equal(body.tx.height, "123");

    await act3.idle();
    const st = (await (await fetch(`${url}/api/act3/survivor/${HASH}`)).json()) as { recording: { status: string } };
    assert.equal(st.recording.status, "recorded");

    const list = (await (await fetch(`${url}/api/survivors`)).json()) as { records: number; wallets: number };
    assert.deepEqual([list.records, list.wallets], [3, 1]);

    const gone = await post("/api/act3/verify", { sessionId: "nope", txHash: HASH });
    assert.equal(gone.status, 410);
  } finally {
    server.close();
  }
});

test("HTTP: no stats source means a clear 503, never a made-up count", async () => {
  const server = createApp().listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/survivors`);
    assert.equal(res.status, 503);
  } finally {
    server.close();
  }
});
