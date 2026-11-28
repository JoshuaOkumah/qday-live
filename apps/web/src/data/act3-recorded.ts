import type { Act3Verify } from "../lib/api.js";

/**
 * The first real Act 3 run, recorded on 27 Nov 2026 (docs/onchain-evidence.md):
 * Joshua's QoreX wallet on https://qday-live.vercel.app. Every value is what our
 * server read back from Diana and what SurvivorRegistry recorded; nothing invented.
 * Shown only in "watch a recorded run", always labelled as recorded.
 */
const ADDR = "qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3";
const TX = "F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD";

export const RECORDED_ACT3 = {
  recordedOn: "27 Nov 2026",
  memo: "QDAYLIVE v1 9b1a5526410ee446",
  windowTxUrl: "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3",
  verify: {
    protected: true,
    checks: [
      { id: "included", label: "in a block, accepted (code 0)", pass: true, detail: "code 0 · block 10858954" },
      { id: "pq-present", label: "post-quantum signature attached", pass: true, detail: "1 ML-DSA-87 layer(s)" },
      { id: "pq-verified", label: "ML-DSA-87 signature verified against the registered key", pass: true, detail: "verified (sign-bytes v2)" },
      { id: "tier", label: "security tier is pqc", pass: true, detail: "tier pqc" },
      { id: "memo", label: "memo matches this session", pass: true, detail: 'memo "QDAYLIVE v1 9b1a5526410ee446"' },
      { id: "self-send", label: "1 uqor to your own address", pass: true, detail: `1 uqor from ${ADDR} to ${ADDR}` },
    ],
    tx: {
      txHash: TX,
      height: "10858954",
      code: 0,
      memo: "QDAYLIVE v1 9b1a5526410ee446",
      signer: ADDR,
      tier: "pqc",
      pqLayer: { present: true, verified: true, count: 1, reason: null },
    },
    txUrl: `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${TX}`,
    survivor: {
      txHash: TX,
      qorAddress: ADDR,
      evmAddress: "0xB13B68f851Bc7d8212dFfC6bd51eF31D0A17E418",
      height: "10858954",
      verifiedAt: "2026-11-27T16:25:00.000Z",
      recording: {
        status: "recorded",
        evmTxHash: "0x5e305a5fcbf6a65785db2a01f89b0f035a22d908304b0836000444a2129af8b5",
        windowTxHash: "A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3",
        updatedAt: "2026-11-27T16:25:10.000Z",
      },
    },
    registry: "0x5052F70e70b69B88906A9C3870c0b5B06E87f29a",
  } satisfies Act3Verify,
};

/** The replay's steps, in order. Each is something that really happened in that run. */
export const REPLAY_STEPS = [
  "QoreX signed 1 uqor to itself with both keys (classic + ML-DSA-87)",
  "Diana included it in block 10858954 (code 0)",
  "our server read it back with inspectTransaction",
  "all 6 checks passed",
  "the server opened a hybrid-signed EVM window, then recorded it in SurvivorRegistry",
] as const;
