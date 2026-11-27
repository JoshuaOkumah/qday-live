import { liftX, type Curve, type Point } from "./curve.ts";
import { sha256Int, sign, verify, type Signature } from "./ecdsa.ts";

/**
 * A local, in-memory SIMULATED ledger. It is not a blockchain and never touches a network.
 * Like a real chain, it only checks that a transfer is signed by the key behind the
 * sending address. It cannot tell the owner apart from anyone who has that key.
 */

/** Address = SEC-style compressed public key: "02"/"03" (y parity) + x in hex. */
export function addressOf(c: Curve, publicKey: { x: bigint; y: bigint }): string {
  const width = Math.ceil(c.p.toString(16).length / 2) * 2;
  return (publicKey.y & 1n ? "03" : "02") + publicKey.x.toString(16).padStart(width, "0");
}

/** Anyone can turn an address back into the public key — that is what the attacker starts from. */
export function publicKeyFromAddress(c: Curve, address: string): Point {
  const m = /^(02|03)([0-9a-f]+)$/.exec(address);
  if (!m) return null;
  const x = BigInt("0x" + m[2]);
  if (x >= c.p) return null;
  return liftX(c, x, m[1] === "03");
}

export interface Transfer {
  readonly from: string;
  readonly to: string;
  /** Whole demo coins. */
  readonly amount: number;
  /** Must equal the sender's current nonce (replay protection). */
  readonly nonce: number;
}

export interface SignedTransfer {
  readonly transfer: Transfer;
  readonly signature: Signature;
}

export type RejectReason =
  | "malformed"
  | "bad-address"
  | "unknown-account"
  | "bad-nonce"
  | "insufficient-funds"
  | "bad-signature";

export type SubmitResult =
  | { accepted: true; txId: string; balanceAfter: number }
  | { accepted: false; reason: RejectReason };

export function encodeTransfer(t: Transfer): string {
  return `qday-toy-ledger/v1|transfer|from=${t.from}|to=${t.to}|amount=${t.amount}|nonce=${t.nonce}`;
}

export async function signTransfer(c: Curve, t: Transfer, privateKey: bigint): Promise<SignedTransfer> {
  return { transfer: t, signature: await sign(c, encodeTransfer(t), privateKey) };
}

interface Account {
  balance: number;
  nonce: number;
}

export interface LedgerEntry {
  readonly txId: string;
  readonly transfer: Transfer;
  readonly signature: Signature;
}

export class SimulatedLedger {
  readonly curve: Curve;
  readonly #accounts = new Map<string, Account>();
  readonly #history: LedgerEntry[] = [];

  constructor(curve: Curve) {
    this.curve = curve;
  }

  /** Genesis credit (no signature needed). */
  credit(address: string, amount: number): void {
    const acct = this.#accounts.get(address) ?? { balance: 0, nonce: 0 };
    acct.balance += amount;
    this.#accounts.set(address, acct);
  }

  balanceOf(address: string): number {
    return this.#accounts.get(address)?.balance ?? 0;
  }

  nonceOf(address: string): number {
    return this.#accounts.get(address)?.nonce ?? 0;
  }

  get history(): readonly LedgerEntry[] {
    return this.#history;
  }

  async submit(signed: SignedTransfer): Promise<SubmitResult> {
    const { transfer: t, signature } = signed;
    if (!Number.isSafeInteger(t.amount) || t.amount <= 0 || !Number.isSafeInteger(t.nonce)) {
      return { accepted: false, reason: "malformed" };
    }
    const publicKey = publicKeyFromAddress(this.curve, t.from);
    if (publicKey === null || publicKeyFromAddress(this.curve, t.to) === null) {
      return { accepted: false, reason: "bad-address" };
    }
    const acct = this.#accounts.get(t.from);
    if (!acct) return { accepted: false, reason: "unknown-account" };
    if (t.nonce !== acct.nonce) return { accepted: false, reason: "bad-nonce" };
    if (t.amount > acct.balance) return { accepted: false, reason: "insufficient-funds" };
    if (!(await verify(this.curve, encodeTransfer(t), signature, publicKey))) {
      return { accepted: false, reason: "bad-signature" };
    }

    acct.balance -= t.amount;
    acct.nonce += 1;
    this.credit(t.to, t.amount);
    const txId = (await sha256Int(`${encodeTransfer(t)}|r=${signature.r}|s=${signature.s}`))
      .toString(16)
      .padStart(64, "0")
      .slice(0, 16);
    this.#history.push({ txId, transfer: t, signature });
    return { accepted: true, txId, balanceAfter: acct.balance };
  }
}
