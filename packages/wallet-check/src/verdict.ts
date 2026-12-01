/**
 * One plain verdict per account, worded only from what Diana returned. Shared by the web
 * wallet check, the server and the CLI, so the wording can't drift between them.
 * Browser-safe: no Node or network imports.
 */

export type Verdict = "protected" | "at-risk" | "not-signed" | "unknown";

/** The fields a verdict is decided from (a subset of a full WalletCheck). */
export interface VerdictInput {
  publicKey: { accountOnChain: boolean; exposed: boolean };
  pqcKey: { registered: boolean };
}

export function verdictOf(r: VerdictInput): Verdict {
  if (r.pqcKey.registered) return "protected";
  if (r.publicKey.exposed) return "at-risk";
  return r.publicKey.accountOnChain ? "not-signed" : "unknown";
}

export const VERDICT: Record<Verdict, { word: string; text: string; tone: "lime" | "orange" | "muted" }> = {
  protected: { word: "protected:", text: "this account has its own second lock (ML-DSA-87).", tone: "lime" },
  "at-risk": {
    word: "at risk:",
    text: "anyone holding this account’s classic key could register their own second lock and take it over.",
    tone: "orange",
  },
  "not-signed": {
    word: "not signed yet:",
    text: "this account exists on Diana but has never signed a transaction, so its public key isn’t on chain and no second lock is registered.",
    tone: "muted",
  },
  unknown: { word: "unknown:", text: "Diana has no record of this address, so there’s nothing to judge yet.", tone: "muted" },
};

/** Kept next to every "protected" verdict: Diana records that a key is registered, not whose it is. */
export const WHOSE_KEY_NOTE =
  "Diana can’t say whose key it is. If you registered it with QoreX, it’s yours; if not, someone else may have registered first.";

/** Why "at risk" matters, and the one fix. */
export const FIX_NOTE =
  "On QoreChain, whoever registers the second lock first owns it, so add yours before anyone holding your classic key can.";
