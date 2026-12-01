/**
 * Read-only V2 evidence checks: SurvivorRegistryV2 on Diana's EVM and the first real QoreX run.
 * Expected values come from docs/evidence/act3-v2-qorex-run.json and the contract's own
 * Ignition record (contracts/ignition/deployments/survivor-registry-v2-diana). Plain eth_call
 * only: no state overrides (they hide Diana's PQC precompiles), no keys, nothing sent.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { inspectTransaction, type FetchLike } from "@qorechain/qoresign/network";
import {
  concat,
  decodeAbiParameters,
  decodeErrorResult,
  decodeEventLog,
  decodeFunctionData,
  decodeFunctionResult,
  encodeFunctionData,
  keccak256,
  stringToBytes,
  toHex,
  type Hex,
} from "viem";
import { REGISTRY_V2_ABI } from "../act3/v2.js";
import { postWithRetry, UnreachableError, type CheckResult } from "./verify.js";

const PQC_VERIFY = "0x0000000000000000000000000000000000000a01";
const PQC_KEY_STATUS = "0x0000000000000000000000000000000000000a02";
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
const V2_EXTRA_ABI = [
  { type: "function", name: "PQC_VERIFY", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "PQC_KEY_STATUS", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "MESSAGE_DOMAIN", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  {
    type: "function",
    name: "messageAt",
    stateMutability: "view",
    inputs: [
      { name: "account", type: "address" },
      { name: "nativeTxHash", type: "bytes32" },
      { name: "nonce", type: "uint64" },
    ],
    outputs: [{ type: "string" }],
  },
  {
    type: "function",
    name: "getSurvivor",
    stateMutability: "view",
    inputs: [{ name: "nativeTxHash", type: "bytes32" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "account", type: "address" },
          { name: "nonce", type: "uint64" },
          { name: "recordedAt", type: "uint64" },
          { name: "blockNumber", type: "uint64" },
          { name: "pqPubkeyHash", type: "bytes32" },
        ],
      },
    ],
  },
] as const;
const ABI = [...REGISTRY_V2_ABI, ...V2_EXTRA_ABI] as const;

export interface ExpectedV2 {
  chainId: string;
  rest: string;
  evmRpc: string;
  contract: { address: string; deployTx: string; deployBlock: number; deployedBytecode: string; source: string };
  run: {
    visitorQor: string;
    visitorEvm: string;
    hybridTx: string;
    hybridHeight: number;
    recordTx: string;
    recordBlock: number;
    nonce: number;
    index: number;
    pqPubkeyHash: string;
    source: string;
  };
}

const readJson = async (root: string, rel: string) => JSON.parse(await readFile(join(root, rel), "utf8"));

export async function loadExpectedV2(root: string): Promise<ExpectedV2> {
  const dir = "contracts/ignition/deployments/survivor-registry-v2-diana";
  const runFile = "docs/evidence/act3-v2-qorex-run.json";
  const address = (await readJson(root, `${dir}/deployed_addresses.json`))["SurvivorRegistryV2Module#SurvivorRegistryV2"] as string;
  const journal = (await readFile(join(root, `${dir}/journal.jsonl`), "utf8"))
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
  const confirmed = journal.find((e) => e.futureId === "SurvivorRegistryV2Module#SurvivorRegistryV2" && e.receipt?.contractAddress);
  const artifact = await readJson(root, `${dir}/artifacts/SurvivorRegistryV2Module#SurvivorRegistryV2.json`);
  if (!address || !confirmed) throw new Error(`no SurvivorRegistryV2 deployment found in ${dir}`);
  const run = await readJson(root, runFile);
  return {
    chainId: run.network.chainId,
    rest: run.network.rest,
    evmRpc: run.network.evmRpc,
    contract: { address, deployTx: confirmed.hash, deployBlock: Number(confirmed.receipt.blockNumber), deployedBytecode: artifact.deployedBytecode, source: dir },
    run: {
      visitorQor: run.visitor.qorAddress,
      visitorEvm: run.visitor.evmAddress,
      hybridTx: run.hybridTx.txhash,
      hybridHeight: run.hybridTx.height,
      recordTx: run.v2Record.evmTxHash,
      recordBlock: run.v2Record.blockNumber,
      nonce: run.v2Record.event.nonce,
      index: run.v2Record.event.index,
      pqPubkeyHash: run.v2Record.event.pqPubkeyHash,
      source: runFile,
    },
  };
}

const ok = (cond: boolean, yes: string, no: string) => ({ cond, text: cond ? `✓ ${yes}` : `✗ ${no}` });
const lc = (s?: string | null) => (s ?? "").toLowerCase();
const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-4)}`;
function result(id: string, title: string, lines: { cond: boolean; text: string }[]): CheckResult {
  return { id, title, status: lines.every((l) => l.cond) ? "PASS" : "FAIL", detail: lines.map((l) => l.text) };
}

export async function runV2Checks(e: ExpectedV2, deps: { fetch: typeof fetch; timeoutMs?: number }) {
  const f: typeof fetch = (input, init) => deps.fetch(input, { ...init, signal: AbortSignal.timeout(deps.timeoutMs ?? 30_000) });
  const rpc = async (method: string, params: unknown[]): Promise<any> => {
    let res: Response;
    try {
      res = await postWithRetry(f, e.evmRpc, JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }));
    } catch (err) {
      throw new UnreachableError(`Diana EVM RPC ${e.evmRpc} did not answer (${(err as Error).message})`);
    }
    if (!res.ok) throw new UnreachableError(`Diana EVM RPC ${e.evmRpc} answered HTTP ${res.status}`);
    const j = await res.json();
    if (j.error) return { error: j.error };
    return { result: j.result };
  };
  const call = async (to: string, data: Hex) => rpc("eth_call", [{ to, data }, "latest"]); // no third (state override) parameter
  const read = async (functionName: string, args: unknown[] = []) => {
    const r = await call(e.contract.address, encodeFunctionData({ abi: ABI, functionName, args } as any));
    if (r.error) throw new Error(`${functionName}: ${r.error.message}`);
    return decodeFunctionResult({ abi: ABI, functionName, data: r.result } as any) as any;
  };
  const C = e.contract.address;
  const R = e.run;
  const checks: CheckResult[] = [];

  // 7 · the contract
  {
    const code: string = (await rpc("eth_getCode", [C, "latest"])).result;
    const dep = (await rpc("eth_getTransactionReceipt", [e.contract.deployTx])).result;
    const pv = await read("PQC_VERIFY");
    const pk = await read("PQC_KEY_STATUS");
    checks.push(
      result("7", `SurvivorRegistryV2 ${C}`, [
        ok(!!code && code !== "0x", `contract code exists (${code ? (code.length - 2) / 2 : 0} bytes)`, "no contract code at this address"),
        ok(lc(code) === lc(e.contract.deployedBytecode), "code equals the compiled artifact in the repo", "code differs from the repo's artifact"),
        ok(lc(pv) === PQC_VERIFY && lc(pk) === PQC_KEY_STATUS, "wired to Diana's PQC precompiles 0x…0a01 / 0x…0a02", `precompiles ${pv} / ${pk}`),
        ok(dep?.status === "0x1" && parseInt(dep?.blockNumber, 16) === e.contract.deployBlock && lc(dep?.contractAddress) === lc(C), `deploy tx ${short(e.contract.deployTx)} succeeded in block ${e.contract.deployBlock}`, `deploy receipt ${dep?.status} block ${dep && parseInt(dep.blockNumber, 16)}`),
      ]),
    );
  }

  // 8 · the real QoreX run: the contract's event, its stored record, the live key, the native tx
  const tx = (await rpc("eth_getTransactionByHash", [R.recordTx])).result;
  const receipt = (await rpc("eth_getTransactionReceipt", [R.recordTx])).result;
  const log = receipt?.logs?.find((l: { address: string }) => lc(l.address) === lc(C));
  const ev = log ? (decodeEventLog({ abi: REGISTRY_V2_ABI, eventName: "SurvivorVerified", data: log.data, topics: log.topics }).args as any) : null;
  const ks = await call(PQC_KEY_STATUS, encodeFunctionData({ abi: PQC_ABI, functionName: "pqcKeyStatus", args: [R.visitorEvm as Hex] }));
  const [registered, algorithmId, pubkey] = decodeFunctionResult({ abi: PQC_ABI, functionName: "pqcKeyStatus", data: ks.result }) as [boolean, number, Hex];
  const stored = await read("getSurvivor", [`0x${R.hybridTx.toLowerCase()}`]);
  let it;
  try {
    it = await inspectTransaction({ rest: e.rest, chainId: e.chainId, txhash: R.hybridTx, fetch: f as unknown as FetchLike });
  } catch (err) {
    throw new UnreachableError(`inspectTransaction failed: ${(err as Error).message}`);
  }
  checks.push(
    result("8", `V2 record ${short(R.recordTx)} for ${R.visitorQor}`, [
      ok(receipt?.status === "0x1" && parseInt(receipt.blockNumber, 16) === R.recordBlock && lc(receipt.to) === lc(C), `receipt: success in block ${R.recordBlock}, sent to V2`, `receipt ${receipt?.status} block ${receipt && parseInt(receipt.blockNumber, 16)}`),
      ok(!!ev && lc(ev.account) === lc(R.visitorEvm), `the contract's SurvivorVerified event names ${R.visitorEvm} (= ${R.visitorQor})`, `event account ${ev?.account}`),
      ok(!!ev && lc(ev.nativeTxHash) === `0x${R.hybridTx.toLowerCase()}` && Number(ev.nonce) === R.nonce && Number(ev.index) === R.index, `event: native tx ${short(R.hybridTx)}, nonce ${R.nonce}, survivor no. ${R.index}`, "event fields differ from the record"),
      ok(lc(stored.account) === lc(R.visitorEvm) && Number(stored.blockNumber) === R.recordBlock, "the contract's stored record matches", "stored record differs"),
      ok(registered && algorithmId === 1 && keccak256(pubkey) === R.pqPubkeyHash && lc(ev?.pqPubkeyHash) === lc(R.pqPubkeyHash), "the key that verified is the account's registered ML-DSA-87 key (pqcKeyStatus, live)", "registered key hash differs"),
      ok(!!it && it.code === 0 && Number(it.height) === R.hybridHeight && it.tier === "pqc" && it.pqLayer.verified === true && it.signer?.address === R.visitorQor, `native tx ${short(R.hybridTx)}: code 0, block ${R.hybridHeight}, tier pqc, ML-DSA-87 verified (QoreSign)`, "native tx check failed"),
    ]),
  );

  // Control: the real recorded signature, one byte flipped, must be rejected.
  let control: CheckResult;
  try {
    const { args } = decodeFunctionData({ abi: REGISTRY_V2_ABI, data: tx.input });
    const sig = args![2] as Hex;
    const domain = (await read("MESSAGE_DOMAIN")) as string;
    const chainId = (await read("cosmosChainId")) as string;
    const message = (await read("messageAt", [R.visitorEvm, `0x${R.hybridTx.toLowerCase()}`, BigInt(R.nonce)])) as string;
    const signed = toHex(concat([stringToBytes(domain), stringToBytes(chainId), stringToBytes("|"), stringToBytes(message)]));
    const verify = async (s: Hex) => {
      const r = await call(PQC_VERIFY, encodeFunctionData({ abi: PQC_ABI, functionName: "pqcVerify", args: [pubkey, s, signed] }));
      return decodeFunctionResult({ abi: PQC_ABI, functionName: "pqcVerify", data: r.result }) as boolean;
    };
    const bytes = Buffer.from(sig.slice(2), "hex");
    bytes[bytes.length >> 1] ^= 1;
    const tampered = toHex(bytes);
    const real = await verify(sig);
    const flipped = await verify(tampered);
    // recordSurvivor simulated (eth_call from the relayer) with the tampered signature.
    const sim = await rpc("eth_call", [{ from: receipt.from, to: C, data: encodeFunctionData({ abi: REGISTRY_V2_ABI, functionName: "recordSurvivor", args: [R.visitorEvm as Hex, `0x${R.hybridTx.toLowerCase()}`, tampered] }) }, "latest"]);
    let simReason = "did not revert";
    if (sim.error) {
      try {
        simReason = `reverts ${decodeErrorResult({ abi: REGISTRY_V2_ABI, data: sim.error.data }).errorName}`;
      } catch {
        simReason = `reverts (${sim.error.message})`;
      }
    }
    const pass = real === true && flipped === false && sim.error !== undefined;
    control = {
      id: "control",
      title: "control: one byte of the recorded V2 ML-DSA-87 signature flipped in memory",
      status: pass ? "PASS" : "FAIL",
      detail: [
        `${real ? "✓" : "✗"} pqcVerify (0x…0a01) accepts the real recorded signature over the contract's own bytes (${(bytes.length)} B signature)`,
        `${flipped === false ? "✓" : "✗"} pqcVerify rejects it with one byte flipped`,
        `${sim.error ? "✓" : "✗"} recordSurvivor simulated with the tampered signature: ${simReason}${simReason.includes("AlreadyRecorded") ? " (the contract refuses a recorded tx before it checks the signature)" : ""}`,
        pass ? "control: tampered signature rejected ✓" : "control: FAILED",
      ],
    };
  } catch (err) {
    if (err instanceof UnreachableError) throw err;
    control = { id: "control", title: "control: V2 tampered signature", status: "FAIL", detail: [`✗ couldn't run the control: ${(err as Error).message}`] };
  }
  return { checks, control };
}
