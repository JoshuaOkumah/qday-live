import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";

import hre from "hardhat";
import { decodeTxRaw, fromBase64, hybridSignBytes, pqcLayers } from "@qorechain/qoresign";
import {
  createPublicClient,
  decodeAbiParameters,
  decodeErrorResult,
  decodeFunctionResult,
  encodeDeployData,
  encodeFunctionData,
  http,
  toHex,
  type Hex,
} from "viem";

// Read-only, keyless check against Diana testnet's REAL PQC precompiles. Plain eth_call only:
// no state overrides (Diana hides the PQC precompiles from calls that carry them), nothing sent.
// Skips (never passes) if Diana can't be reached.

const RPC = "https://evm-testnet.qore.host";
const CHAIN = "qorechain-diana";
const DEMO = "0x135e5891e4d7d1fc31f40b069361920f858a1cc2" as Hex; // qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s
const VISITOR = "0xb13b68f851bc7d8212dffc6bd51ef31d0a17e418" as Hex; // qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3
const F699 = "F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD";
const PQC_ABI = [
  {
    type: "function",
    name: "pqcVerify",
    stateMutability: "view",
    inputs: [
      { name: "pubkey", type: "bytes" },
      { name: "signature", type: "bytes" },
      { name: "message", type: "bytes" },
    ],
    outputs: [{ name: "valid", type: "bool" }],
  },
  {
    type: "function",
    name: "pqcKeyStatus",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [
      { name: "registered", type: "bool" },
      { name: "algorithmId", type: "uint8" },
      { name: "pubkey", type: "bytes" },
    ],
  },
] as const;

const client = createPublicClient({ transport: http(RPC, { timeout: 30_000 }) });

async function reachable(): Promise<boolean> {
  try {
    return (await client.getChainId()) === 9800;
  } catch {
    return false;
  }
}

describe("SurvivorRegistryV2 against Diana's real precompiles (read-only)", async () => {
  const live = await reachable();
  const opts = { skip: live ? false : "Diana EVM RPC unreachable: not checked" };

  const probe = await hre.artifacts.readArtifact("SurvivorRegistryV2Probe");
  const v2 = await hre.artifacts.readArtifact("SurvivorRegistryV2");
  const from = toHex(randomBytes(20)) as Hex;

  async function tryRecord(account: Hex, signature: Hex) {
    const data = encodeDeployData({ abi: probe.abi, bytecode: probe.bytecode as Hex, args: [CHAIN, 1, account, `0x${F699}`, signature] });
    const r = await client.call({ account: from, data });
    const [recorded, err] = decodeAbiParameters([{ type: "bool" }, { type: "bytes" }, { type: "uint256" }, { type: "uint64" }], r.data!);
    return { recorded, error: recorded ? null : decodeErrorResult({ abi: v2.abi, data: err as Hex }) };
  }

  it("pqcKeyStatus (0x0A02) returns the demo account's registered ML-DSA-87 key", opts, async () => {
    const r = await client.call({ to: "0x0000000000000000000000000000000000000a02", data: encodeFunctionData({ abi: PQC_ABI, functionName: "pqcKeyStatus", args: [DEMO] }) });
    const [registered, algorithmId, pubkey] = decodeFunctionResult({ abi: PQC_ABI, functionName: "pqcKeyStatus", data: r.data! });
    assert.equal(registered, true);
    assert.equal(algorithmId, 1);
    assert.equal((pubkey.length - 2) / 2, 2592);
  });

  it("pqcVerify (0x0A01) accepts the real Act 3 hybrid signature and rejects it with one byte flipped", opts, async () => {
    const res = await fetch(`https://rpc-testnet.qore.host/tx?hash=0x${F699}`);
    const { bodyBytes, authInfoBytes } = decodeTxRaw(fromBase64(((await res.json()) as { result: { tx: string } }).result.tx));
    const sig = pqcLayers(bodyBytes)[0]!.signature;
    const msg = toHex(hybridSignBytes({ chainId: CHAIN, bodyBytes, authInfoBytes, signBytesVersion: "v2" }));
    const ks = await client.call({ to: "0x0000000000000000000000000000000000000a02", data: encodeFunctionData({ abi: PQC_ABI, functionName: "pqcKeyStatus", args: [VISITOR] }) });
    const [, , pubkey] = decodeFunctionResult({ abi: PQC_ABI, functionName: "pqcKeyStatus", data: ks.data! });
    const verify = async (s: Uint8Array) => {
      const r = await client.call({ to: "0x0000000000000000000000000000000000000a01", data: encodeFunctionData({ abi: PQC_ABI, functionName: "pqcVerify", args: [pubkey, toHex(s), msg] }) });
      return decodeFunctionResult({ abi: PQC_ABI, functionName: "pqcVerify", data: r.data! });
    };
    assert.equal(await verify(sig), true);
    const bad = new Uint8Array(sig);
    bad[bad.length >> 1] ^= 1;
    assert.equal(await verify(bad), false);
  });

  it("V2 refuses a registered account without its own signature (InvalidSignature)", opts, async () => {
    const r = await tryRecord(DEMO, toHex(randomBytes(4627)) as Hex);
    assert.equal(r.recorded, false);
    assert.equal(r.error?.errorName, "InvalidSignature");
  });

  it("V2 refuses an account with no registered key (KeyNotRegistered)", opts, async () => {
    const r = await tryRecord(toHex(randomBytes(20)) as Hex, toHex(randomBytes(4627)) as Hex);
    assert.equal(r.recorded, false);
    assert.equal(r.error?.errorName, "KeyNotRegistered");
  });
});
