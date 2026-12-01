import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app.js";
import { memorySessions } from "../src/act3/sessions.js";
import { jsonSurvivorStore, type RecordingStatus } from "../src/act3/store.js";
import { createV2Service, notConfiguredV2, V2Error, type V2Outcome, type V2Relay } from "../src/act3/v2.js";

const TX = "AB".repeat(32);
const EVM = "0x135e5891e4d7d1fc31F40B069361920F858a1cc2";
const QOR = "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s";
const SIG = Buffer.alloc(4627, 7).toString("base64");

function setup(opts: { relay?: Partial<V2Relay>; recording?: RecordingStatus; bind?: boolean } = {}) {
  const sessions = memorySessions();
  const store = jsonSurvivorStore();
  const calls: { account: string; tx: string; sigLen: number }[] = [];
  const relay: V2Relay = {
    configured: true,
    contract: "0x00000000000000000000000000000000000000V2",
    message: async (a, t) => `QDAYLIVE-SURVIVOR-V2|evm-chain:9800|contract:0xv2|account:${a.toLowerCase()}|nonce:0|native-tx:${t}`,
    record: async (account, tx, sig): Promise<V2Outcome> => {
      calls.push({ account, tx, sigLen: sig.length });
      return { status: "recorded", contract: "0xv2", evmTxHash: "0xrec", blockNumber: "1", event: { account, nativeTxHash: tx, nonce: "0", index: "1", pqPubkeyHash: "0xpk" } };
    },
    ...opts.relay,
  };
  const s = sessions.create();
  if (opts.bind !== false) {
    sessions.bind(s.id, TX);
    store.put({ txHash: TX, qorAddress: QOR, evmAddress: EVM, height: "10", verifiedAt: "now", recording: { status: opts.recording ?? "recorded", updatedAt: "now" } });
  }
  return { svc: createV2Service({ sessions, store, relay, chainId: "qorechain-diana" }), session: s, calls };
}

test("prepare returns the contract's own text for the session's protected tx", async () => {
  const { svc, session } = setup();
  const p = await svc.prepare(session.id);
  assert.equal(p.nativeTxHash, TX);
  assert.equal(p.qorAddress, QOR);
  assert.equal(p.account, EVM);
  assert.equal(p.chainId, "qorechain-diana");
  assert.match(p.message, /^QDAYLIVE-SURVIVOR-V2\|/);
});

test("record relays the signature for the session's own tx and returns the contract's result unchanged", async () => {
  const { svc, session, calls } = setup();
  const r = await svc.record(session.id, SIG);
  assert.equal(r.status, "recorded");
  assert.deepEqual(calls, [{ account: EVM, tx: TX, sigLen: 4627 }]);
});

test("a contract refusal is passed through as the contract's own error, never turned into a result", async () => {
  const { svc, session } = setup({ relay: { record: async () => ({ status: "refused", contract: "0xv2", error: "InvalidSignature", args: [] }) } });
  assert.deepEqual(await svc.record(session.id, SIG), { status: "refused", contract: "0xv2", error: "InvalidSignature", args: [] });
});

test("no protected tx in the session, expired session, bad signature, V1 still writing: refused before relaying", async (t) => {
  await t.test("not protected", async () => {
    const { svc, session, calls } = setup({ bind: false });
    await assert.rejects(svc.record(session.id, SIG), (e) => e instanceof V2Error && e.code === "not-protected");
    assert.equal(calls.length, 0);
  });
  await t.test("expired", async () => {
    const { svc } = setup();
    await assert.rejects(svc.prepare("nope"), (e) => e instanceof V2Error && e.code === "session-expired");
  });
  await t.test("bad signature", async () => {
    const { svc, session, calls } = setup();
    await assert.rejects(svc.record(session.id, "not base64!"), (e) => e instanceof V2Error && e.code === "bad-request");
    await assert.rejects(svc.record(session.id, "AAAA"), (e) => e instanceof V2Error && e.code === "bad-request");
    assert.equal(calls.length, 0);
  });
  await t.test("busy while V1 is recording", async () => {
    const { svc, session } = setup({ recording: "recording" });
    await assert.rejects(svc.record(session.id, SIG), (e) => e instanceof V2Error && e.code === "busy");
  });
});

test("HTTP: V2 is off unless configured (503); on, it reports its contract", async () => {
  const off = createV2Service({ sessions: memorySessions(), store: jsonSurvivorStore(), relay: notConfiguredV2, chainId: "qorechain-diana" });
  const { svc, session } = setup();
  for (const [v2, expectOn] of [[off, false], [svc, true]] as const) {
    const server = createApp({ v2 }).listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const st = (await (await fetch(`${base}/api/act3/v2`)).json()) as { configured: boolean; contract: string | null };
      assert.equal(st.configured, expectOn);
      const res = await fetch(`${base}/api/act3/v2/record`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId: session.id, pqSignature: SIG }) });
      assert.equal(res.status, expectOn ? 200 : 503);
    } finally {
      server.close();
    }
  }
});
