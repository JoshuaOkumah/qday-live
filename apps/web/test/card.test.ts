import { test } from "node:test";
import assert from "node:assert/strict";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import type { InspectedTransaction } from "@qorechain/qoresign/network";
import { judge, verifySurvivor, cardPage, RECORDED, type Inspect } from "../api/_lib/card.ts";
import { imageResponse, pageResponse } from "../api/_lib/handlers.ts";

const ME = "qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3";
const OTHER = "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s";
const HASH = "AB".repeat(32);

const send = (from = ME, to = ME, amount = "1") =>
  Buffer.from(MsgSend.encode(MsgSend.fromPartial({ fromAddress: from, toAddress: to, amount: [{ denom: "uqor", amount }] })).finish()).toString("base64");

function hybridTx(over: Partial<InspectedTransaction> = {}): InspectedTransaction {
  return {
    txhash: HASH,
    chainId: "qorechain-diana",
    height: 123n,
    code: 0,
    codespace: "",
    memo: "QDAYLIVE v1 9b1a5526410ee446",
    messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: send() }],
    signer: { address: ME, keyType: "secp256k1" as never, publicKey: "", sequence: 1n },
    fee: { amount: [], gasLimit: 400000n },
    pqLayer: { present: true, count: 1, algorithmId: 1, verified: true, signBytesVersion: "v2" as never },
    tier: "pqc",
    ...over,
  };
}

const always = (tx: InspectedTransaction | undefined): Inspect => async () => tx;

test("a protected Q-Day Live self-send passes", () => {
  assert.equal(judge(hybridTx()), null);
});

test("every rule refuses on its own, in plain words", async (t) => {
  const cases: Array<[string, Partial<InspectedTransaction>, RegExp]> = [
    ["failed", { code: 20, codespace: "pqc" }, /did not accept it \(code 20 · pqc\)/],
    ["no pq layer", { pqLayer: { present: false, count: 0 } }, /no ML-DSA-87 signature/],
    ["pq not verified", { pqLayer: { present: true, count: 1, verified: false, reason: "bad sig" } }, /not verified \(bad sig\)/],
    ["classical tier", { tier: "classical" }, /tier is classical/],
    ["other memo", { memo: "hello" }, /isn't a Q-Day Live transaction/],
    ["sent to someone else", { messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: send(ME, OTHER) }] }, /self-send/],
    ["sent 2 uqor", { messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: send(ME, ME, "2") }] }, /self-send/],
    ["another message", { messages: [{ typeUrl: "/qorechain.pqc.v1.MsgOpenEVMWindow", value: "" }] }, /self-send/],
  ];
  for (const [name, over, why] of cases) await t.test(name, () => assert.match(judge(hybridTx(over)) ?? "", why));
});

test("bad hash, unknown tx, unreachable chain and borrowed 'recorded run' are all refused", async () => {
  assert.deepEqual(await verifySurvivor("nothex", null, always(hybridTx())), { ok: false, status: 400, reason: "that isn't a transaction hash" });
  assert.equal(((await verifySurvivor("CD".repeat(32), null, always(undefined))) as { status: number }).status, 404);
  const down = await verifySurvivor("EF".repeat(32), null, async () => {
    throw new Error("ECONNRESET");
  });
  assert.deepEqual(down, { ok: false, status: 503, reason: "we couldn't reach Diana testnet just now" });
  const borrowed = await verifySurvivor(HASH, "recorded", always(hybridTx()));
  assert.equal(borrowed.ok, false);
  const real = await verifySurvivor(RECORDED.txHash.toLowerCase(), "recorded", always(hybridTx()));
  assert.deepEqual(real, { ok: true, txHash: RECORDED.txHash, address: ME, run: "recorded" });
});

test("the share page gives X the card image only for a verified run", async () => {
  const ok = await pageResponse(new Request(`https://x.test/api/card?tx=${HASH}`), always(hybridTx()));
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, new RegExp(`twitter:image" content="https://qday-live.vercel.app/card/${HASH}.png"`));
  assert.match(html, /<title>I survived Q-Day on QoreChain/);

  const no = await pageResponse(new Request(`https://x.test/api/card?tx=${"12".repeat(32)}`), always(hybridTx({ tier: "classical" })));
  assert.equal(no.status, 404);
  const noHtml = await no.text();
  assert.match(noHtml, /og:image" content="https:\/\/qday-live.vercel.app\/og.png"/);
  assert.doesNotMatch(noHtml, /I survived/);
  assert.match(noHtml, /No survivor card here: its security tier is classical, not pqc/);
});

test("page text is escaped", () => {
  const html = cardPage({ ok: false, status: 404, reason: '<script>"x"</script>' }, null);
  assert.doesNotMatch(html, /<script>"x"/);
  assert.match(html, /&lt;script&gt;&quot;x&quot;/);
});

test("the image is a real 1200×630 PNG for a verified run, and refused otherwise", async () => {
  const r = await imageResponse(new Request(`https://x.test/api/card-image?tx=${"34".repeat(32)}`), always(hybridTx()));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/png");
  const png = Buffer.from(await r.arrayBuffer());
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);

  const no = await imageResponse(new Request(`https://x.test/api/card-image?tx=${"56".repeat(32)}`), always(hybridTx({ code: 5 })));
  assert.equal(no.status, 404);
  assert.match(await no.text(), /No survivor card/);
});
