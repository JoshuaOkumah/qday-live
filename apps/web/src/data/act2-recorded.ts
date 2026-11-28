import type { Act2Run } from "../lib/api.js";

/**
 * A real Act 2 result, recorded on 27 Nov 2026 (docs/onchain-evidence.md), bundled
 * so the page can show real evidence at once while our free server wakes up, or
 * when it can't be reached. Always shown labelled as a past run with its time and
 * hash; it never moves the locks or the badge. Nothing here is invented: every
 * field is Diana's verbatim reply or what the attacker sent in that run.
 */
export const RECORDED_ACT2 = {
  id: "recorded-2026-11-27",
  ranAt: "2026-11-27T14:56:08.000Z",
  network: { name: "diana testnet", chainId: "qorechain-diana", rest: "https://api-testnet.qore.host" },
  demo: {
    address: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s",
    pqcKey: { registered: true, algorithm: "dilithium5", keyType: "hybrid", sinceHeight: "10855188" },
  },
  attacker: { address: "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv" },
  sent: {
    message: "/cosmos.bank.v1beta1.MsgSend",
    from: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s",
    to: "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv",
    amount: "1 uqor",
    memo: "QDAYLIVE v1 act2 classic-only f454fc10",
    signatures: "classic secp256k1 only",
    pqSignatureAttached: false,
  },
  response: {
    code: 20,
    codespace: "pqc",
    raw_log:
      "account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key and must include the hybrid signature extension (hybrid mode: required): hybrid PQC signature required",
    txhash: "E5B544E4A1200D966DBC25B40DC40416BFD7617FFA159495618B125988431A22",
    height: "0",
  },
  included: null,
  verdict: "refused",
  pqRelated: true,
  txUrl: null,
} as const satisfies Act2Run["result"];

export const recordedAct2Run = (): Act2Run => ({
  result: RECORDED_ACT2 as unknown as Act2Run["result"],
  cached: true,
  ageMs: Date.now() - Date.parse(RECORDED_ACT2.ranAt),
});
