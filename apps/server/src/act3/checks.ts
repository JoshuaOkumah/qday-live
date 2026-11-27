/**
 * Is this transaction a protected one? Pure function over what qoresign's
 * `inspectTransaction` read back from the chain, so every rule is testable and
 * every rule's result is shown to the visitor.
 *
 * "protected" only when ALL hold (CLAUDE.md §3, plus the self-send check):
 *   code 0 · ML-DSA-87 layer present · verified against the registered key ·
 *   tier "pqc" · memo carries this session's nonce · exactly one MsgSend of
 *   1 uqor from the signer to the signer.
 */
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import type { InspectedTransaction } from "@qorechain/qoresign/network";
import { memoFor } from "./sessions.js";

export type CheckId = "included" | "pq-present" | "pq-verified" | "tier" | "memo" | "self-send";

export interface Check {
  id: CheckId;
  label: string;
  pass: boolean;
  /** What the chain actually said, in plain words. */
  detail: string;
}

const MSG_SEND = "/cosmos.bank.v1beta1.MsgSend";

function selfSend(tx: InspectedTransaction): { pass: boolean; detail: string } {
  if (tx.messages.length !== 1) return { pass: false, detail: `${tx.messages.length} messages, expected 1` };
  const m = tx.messages[0]!;
  if (m.typeUrl !== MSG_SEND) return { pass: false, detail: `message is ${m.typeUrl}` };
  let send: MsgSend;
  try {
    send = MsgSend.decode(Buffer.from(m.value, "base64"));
  } catch {
    return { pass: false, detail: "message could not be decoded" };
  }
  const signer = tx.signer?.address;
  const amount = send.amount.map((c) => `${c.amount} ${c.denom}`).join(", ");
  const ok =
    signer !== undefined &&
    send.fromAddress === signer &&
    send.toAddress === signer &&
    send.amount.length === 1 &&
    send.amount[0]!.denom === "uqor" &&
    send.amount[0]!.amount === "1";
  return { pass: ok, detail: `${amount} from ${send.fromAddress} to ${send.toAddress}` };
}

export function protectionChecks(tx: InspectedTransaction, nonce: string): Check[] {
  const pq = tx.pqLayer;
  const send = selfSend(tx);
  return [
    { id: "included", label: "in a block, accepted (code 0)", pass: tx.code === 0, detail: `code ${tx.code}${tx.codespace ? ` · ${tx.codespace}` : ""} · block ${tx.height}` },
    { id: "pq-present", label: "post-quantum signature attached", pass: pq.present === true, detail: pq.present ? `${pq.count} ML-DSA-87 layer(s)` : "no ML-DSA-87 layer" },
    {
      id: "pq-verified",
      label: "ML-DSA-87 signature verified against the registered key",
      pass: pq.verified === true,
      detail: pq.verified === true ? `verified (sign-bytes ${pq.signBytesVersion ?? "?"})` : `not verified${pq.reason ? `: ${pq.reason}` : ""}`,
    },
    { id: "tier", label: "security tier is pqc", pass: tx.tier === "pqc", detail: `tier ${tx.tier}` },
    { id: "memo", label: "memo matches this session", pass: tx.memo === memoFor(nonce), detail: `memo "${tx.memo}"` },
    { id: "self-send", label: "1 uqor to your own address", pass: send.pass, detail: send.detail },
  ];
}

export const isProtected = (checks: Check[]) => checks.every((c) => c.pass);
