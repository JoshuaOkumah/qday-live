/**
 * QoreX integration. Only calls from the official `@qorechain/qorex-types`:
 * getQorexNative, hasCapability, getKey, qorexSignAndBroadcast, and the EVM
 * provider's eth_chainId to read which network QoreX has selected.
 * (signArbitrary is refused by current QoreX builds and is not used.)
 */
import {
  QORECHAIN_TESTNET_CHAIN_ID,
  QORECHAIN_TESTNET_EVM_CHAIN_ID,
  QOREX_DOWNLOAD_URLS,
  getQorexNative,
  hasCapability,
  isQorexIntegrationError,
  qorexSignAndBroadcast,
  type QorexSignAndBroadcastResult,
} from "@qorechain/qorex-types";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";

export const CHAIN_ID = QORECHAIN_TESTNET_CHAIN_ID;
export const INSTALL_LINKS = QOREX_DOWNLOAD_URLS;

export type WalletIssue =
  | { kind: "not-installed" }
  | { kind: "outdated" }
  | { kind: "wrong-network" }
  | { kind: "declined" }
  | { kind: "pqc-key-missing"; detail: string }
  | { kind: "tx-failed"; code: number; txHash: string }
  | { kind: "unknown"; detail: string };

export class WalletError extends Error {
  constructor(readonly issue: WalletIssue) {
    super(issue.kind);
  }
}

/** QoreX can inject after page load; wait briefly. */
export async function waitForQorex(timeoutMs = 1500): Promise<boolean> {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    if (getQorexNative()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return Boolean(getQorexNative());
}

/** EVM chain id selected in QoreX (answers even while locked), or null. */
async function selectedEvmChainId(): Promise<number | null> {
  try {
    const hex = (await (window as any).qorex?.evm?.request({ method: "eth_chainId" })) as string | undefined;
    return hex ? parseInt(hex, 16) : null;
  } catch {
    return null;
  }
}

export function classify(e: unknown): WalletIssue {
  if (e instanceof WalletError) return e.issue;
  if (isQorexIntegrationError(e, "QOREX_NOT_INSTALLED")) return { kind: "not-installed" };
  if (isQorexIntegrationError(e, "QOREX_NOT_SUPPORTED_YET")) return { kind: "outdated" };
  const err = e as { code?: number; message?: string };
  const msg = String(err?.message ?? e);
  if (err?.code === 4001 || /user rejected|rejected by user|denied|declined/i.test(msg)) return { kind: "declined" };
  if (/does not match the active network|unsupported chain/i.test(msg)) return { kind: "wrong-network" };
  if (err?.code === 4100 || /pqc-key-missing/i.test(msg)) return { kind: "pqc-key-missing", detail: msg };
  return { kind: "unknown", detail: msg };
}

/** Connect the site and return the active qor1… address. */
export async function connect(): Promise<string> {
  const native = getQorexNative();
  if (!native) throw new WalletError({ kind: "not-installed" });
  if (!hasCapability(native, "signAndBroadcast") && typeof native.signAndBroadcast !== "function") {
    throw new WalletError({ kind: "outdated" });
  }
  const evm = await selectedEvmChainId();
  if (evm !== null && evm !== QORECHAIN_TESTNET_EVM_CHAIN_ID) throw new WalletError({ kind: "wrong-network" });
  try {
    return (await native.getKey(CHAIN_ID)).bech32Address;
  } catch (e) {
    throw new WalletError(classify(e));
  }
}

/**
 * The Act 3 transaction: 1 uqor to yourself with the session memo. QoreX shows
 * it, sets the fee, adds the hybrid secp256k1 + ML-DSA-87 signature and
 * broadcasts. Whether it is protected is decided by the server reading it back
 * from the chain, not by this result.
 */
export async function sendProtectedTx(address: string, memo: string): Promise<QorexSignAndBroadcastResult> {
  const value = MsgSend.encode(
    MsgSend.fromPartial({ fromAddress: address, toAddress: address, amount: [{ denom: "uqor", amount: "1" }] }),
  ).finish();
  let result: QorexSignAndBroadcastResult;
  try {
    result = await qorexSignAndBroadcast({
      chainId: CHAIN_ID,
      messages: [{ typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: Array.from(value) }],
      memo,
    });
  } catch (e) {
    throw new WalletError(classify(e));
  }
  if (result.code !== 0) throw new WalletError({ kind: "tx-failed", code: result.code, txHash: result.txHash });
  return result;
}
