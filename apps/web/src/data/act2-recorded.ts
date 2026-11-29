import type { Act2Run } from "../lib/api.js";

/**
 * A real Act 2 result, recorded on 29 Nov 2026 (docs/evidence/act2-takeover-refused-run.json),
 * bundled so the page can show real evidence at once while our free server wakes up, or
 * when it can't be reached. Always shown labelled as a past run with its time and hash;
 * it never moves the locks or the badge. Nothing here is invented: every field is Diana's
 * verbatim reply or what the attacker sent in that run.
 */
export const RECORDED_ACT2 = {
  kind: "takeover",
  id: "recorded-2026-11-29",
  ranAt: "2026-11-29T04:26:08.697Z",
  network: { name: "diana testnet", chainId: "qorechain-diana", rest: "https://api-testnet.qore.host" },
  demo: {
    address: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s",
    pqcKey: { registered: true, algorithm: "dilithium5", keyType: "hybrid", sinceHeight: "10855188" },
  },
  attacker: { address: "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv" },
  sent: {
    message: "/qorechain.pqc.v1.MsgRegisterPQCKeyV2",
    from: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s",
    newKey: "the thief's own ML-DSA-87 key (17065c39af266973…)",
    memo: "QDAYLIVE v1 act2 takeover 908a1e1a",
    signatures: "classic secp256k1 only",
    pqSignatureAttached: false,
    bytes: 7545,
  },
  response: {
    code: 234,
    codespace: "pqc",
    raw_log:
      "account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key; register and migrate need its hybrid signature: PQC key maintenance from a keyed account needs the hybrid signature",
    txhash: "C7B6539C4FDDF71C35F1D853402F8C94AB66F2F7689D041EC11AD4A044E9F861",
    height: "0",
  },
  included: null,
  verdict: "refused",
  pqRelated: true,
  txUrl: null,
  transfer: {
    sent: {
      message: "/cosmos.bank.v1beta1.MsgSend",
      from: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s",
      to: "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv",
      amount: "1 uqor",
      memo: "QDAYLIVE v1 act2 classic-only 908a1e1a",
      signatures: "classic secp256k1 only",
      pqSignatureAttached: false,
      bytes: 358,
    },
    response: {
      code: 20,
      codespace: "pqc",
      raw_log:
        "account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key and must include the hybrid signature extension (hybrid mode: required): hybrid PQC signature required",
      txhash: "311ECB9808B21247035431876BB8820ED2ABDBFD91DB56DDA1204CB37DE01703",
      height: "0",
    },
    included: null,
    verdict: "refused",
    pqRelated: true,
    txUrl: null,
  },
} as const satisfies Act2Run["result"];

export function recordedAct2Run(now = Date.now()): Act2Run {
  return { result: RECORDED_ACT2 as unknown as Act2Run["result"], cached: true, ageMs: now - Date.parse(RECORDED_ACT2.ranAt) };
}
