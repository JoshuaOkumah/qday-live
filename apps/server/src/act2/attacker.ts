/**
 * The Act 2 "attacker who already broke the classic key".
 *
 * Builds a QoreChain native MsgSend exactly the way the official SDK does
 * (`signClassicalEth`: eth_secp256k1 pubkey, SIGN_MODE_DIRECT, keccak256 over
 * the SignDoc) but with ONLY the classic signature: no
 * `/qorechain.pqc.v1.PQCHybridSignature` extension. Whether Diana accepts that
 * is the chain's decision; this file never decides.
 */
import { addressesFrom20, signClassicalEth } from "@qorechain/sdk";
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";

export const MSG_SEND_TYPE_URL = "/cosmos.bank.v1beta1.MsgSend";
export const HYBRID_SIG_TYPE_URL = "/qorechain.pqc.v1.PQCHybridSignature";

export interface ClassicKey {
  privateKeyHex: string; // 0x…
  publicKeyHex: string; // 0x… compressed, 33 bytes
  address: string; // qor1…
}

/** qor1 address of a compressed secp256k1 pubkey: keccak256(uncompressed[1:])[12:]. */
export function addressFromPublicKey(compressed: Uint8Array): string {
  const uncompressed = secp256k1.ProjectivePoint.fromHex(compressed).toRawBytes(false);
  return addressesFrom20(keccak_256(uncompressed.subarray(1)).subarray(12)).cosmos;
}

export function classicKeyFromPrivate(privateKeyHex: string): ClassicKey {
  const priv = hexToBytes(privateKeyHex.replace(/^0x/, ""));
  const pub = secp256k1.getPublicKey(priv, true);
  return {
    privateKeyHex: `0x${bytesToHex(priv)}`,
    publicKeyHex: `0x${bytesToHex(pub)}`,
    address: addressFromPublicKey(pub),
  };
}

export interface ForgedSendParams {
  key: ClassicKey;
  chainId: string;
  accountNumber: bigint;
  sequence: bigint;
  toAddress: string;
  amountUqor: string;
  feeUqor: string;
  gasLimit: number;
  memo: string;
}

export interface ForgedSend {
  txBytes: Uint8Array;
  /** What the evidence box can say about the tx we sent (all checkable from txBytes). */
  summary: {
    message: string;
    from: string;
    to: string;
    amount: string;
    memo: string;
    signatures: "classic secp256k1 only";
    pqSignatureAttached: false;
    bytes: number;
  };
}

/** Sign a MsgSend with the classic key only. */
export function forgeClassicOnlySend(p: ForgedSendParams): ForgedSend {
  const value = MsgSend.encode(
    MsgSend.fromPartial({
      fromAddress: p.key.address,
      toAddress: p.toAddress,
      amount: [{ denom: "uqor", amount: p.amountUqor }],
    }),
  ).finish();

  const { txRawBytes } = signClassicalEth({
    account: { privateKey: p.key.privateKeyHex, publicKey: p.key.publicKeyHex },
    chainId: p.chainId,
    accountNumber: p.accountNumber,
    sequence: p.sequence,
    messages: [{ typeUrl: MSG_SEND_TYPE_URL, value }],
    fee: { amount: [{ denom: "uqor", amount: p.feeUqor }], gas: String(p.gasLimit) },
    memo: p.memo,
  });

  return {
    txBytes: txRawBytes,
    summary: {
      message: MSG_SEND_TYPE_URL,
      from: p.key.address,
      to: p.toAddress,
      amount: `${p.amountUqor} uqor`,
      memo: p.memo,
      signatures: "classic secp256k1 only",
      pqSignatureAttached: false,
      bytes: txRawBytes.length,
    },
  };
}
