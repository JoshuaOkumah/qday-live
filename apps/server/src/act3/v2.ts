/**
 * Act 3, V2: the survivor signs their own record with their ML-DSA-87 key (QoreX
 * signArbitrary), and SurvivorRegistryV2 checks that signature ON CHAIN through Diana's
 * pqcKeyStatus (0x0A02) and pqcVerify (0x0A01) precompiles.
 *
 * The server only relays and pays gas. It never decides the result:
 * - the text to sign comes from the contract (`message`), not from this server;
 * - before sending, the call is simulated with a plain eth_call (no state overrides, which
 *   would hide the PQC precompiles); if the contract refuses, nothing is sent and the
 *   contract's own error is returned;
 * - "recorded" is reported only from a successful receipt and the contract's own event.
 */
import { StargateClient } from "@cosmjs/stargate";
import { EthNativeSigner, openEvmWindowMsg, unifiedAccountFromSeed, type UnifiedAccount } from "@qorechain/sdk";
import { evmWindowCost, evmWindowStatus } from "@qorechain/evm";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  defineChain,
  http,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { SessionStore } from "./sessions.js";
import type { SurvivorStore } from "./store.js";

export const REGISTRY_V2_ABI = [
  {
    type: "function",
    name: "message",
    stateMutability: "view",
    inputs: [
      { name: "account", type: "address" },
      { name: "nativeTxHash", type: "bytes32" },
    ],
    outputs: [{ type: "string" }],
  },
  {
    type: "function",
    name: "recordSurvivor",
    stateMutability: "nonpayable",
    inputs: [
      { name: "account", type: "address" },
      { name: "nativeTxHash", type: "bytes32" },
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
  },
  { type: "function", name: "isRecorded", stateMutability: "view", inputs: [{ name: "nativeTxHash", type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "cosmosChainId", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  {
    type: "event",
    name: "SurvivorVerified",
    inputs: [
      { name: "account", type: "address", indexed: true },
      { name: "nativeTxHash", type: "bytes32", indexed: true },
      { name: "nonce", type: "uint64", indexed: false },
      { name: "index", type: "uint256", indexed: false },
      { name: "pqPubkeyHash", type: "bytes32", indexed: false },
    ],
  },
  { type: "error", name: "EmptyField", inputs: [] },
  { type: "error", name: "AlreadyRecorded", inputs: [{ name: "nativeTxHash", type: "bytes32" }] },
  { type: "error", name: "KeyNotRegistered", inputs: [{ name: "account", type: "address" }] },
  { type: "error", name: "NotMlDsa87", inputs: [{ name: "algorithmId", type: "uint8" }] },
  { type: "error", name: "InvalidSignature", inputs: [] },
  { type: "error", name: "UnknownSurvivor", inputs: [{ name: "nativeTxHash", type: "bytes32" }] },
] as const;

export type V2Outcome =
  | {
      status: "recorded";
      contract: string;
      evmTxHash: string;
      blockNumber: string;
      event: { account: string; nativeTxHash: string; nonce: string; index: string; pqPubkeyHash: string };
      windowTxHash?: string;
    }
  | { status: "already-recorded"; contract: string }
  /** The contract refused it in simulation; nothing was sent. `error` is the contract's own error name. */
  | { status: "refused"; contract: string; error: string; args: string[] };

export interface V2Relay {
  readonly configured: boolean;
  readonly contract?: string;
  message(account: string, nativeTxHash: string): Promise<string>;
  record(account: string, nativeTxHash: string, signature: Uint8Array): Promise<V2Outcome>;
}

export const notConfiguredV2: V2Relay = {
  configured: false,
  message: () => Promise.reject(new Error("V2 is not configured on this server")),
  record: () => Promise.reject(new Error("V2 is not configured on this server")),
};

export interface V2RelayConfig {
  verifierPrivateKey: string;
  verifierRecoveryCode: string;
  registryV2: string;
  /** The V1 registry, kept in the EVM window's allowed targets so V1 recording keeps working. */
  registryV1?: string;
  chainId: string;
  evmChainId: number;
  rest: string;
  rpc: string;
  evmRpc: string;
  windowBlocks: number;
  windowTxs: number;
}

const MAX_FEE_CAP = 250_000_000_000n;
const NATIVE_FEE = { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" };
const hash32 = (h: string) => `0x${h.toLowerCase()}` as Hex;

export function qoreChainV2Relay(cfg: V2RelayConfig): V2Relay {
  const account: UnifiedAccount = unifiedAccountFromSeed(Uint8Array.from(Buffer.from(cfg.verifierPrivateKey.slice(2), "hex")), {
    recoveryCode: cfg.verifierRecoveryCode,
  });
  const chain = defineChain({
    id: cfg.evmChainId,
    name: "QoreChain Diana",
    nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
    rpcUrls: { default: { http: [cfg.evmRpc] } },
  });
  const publicClient = createPublicClient({ chain, transport: http(cfg.evmRpc) });
  const relayer = privateKeyToAccount(cfg.verifierPrivateKey as Hex);
  const wallet = createWalletClient({ account: relayer, chain, transport: http(cfg.evmRpc) });
  const registry = cfg.registryV2 as Hex;
  const targets = [registry, ...(cfg.registryV1 ? [cfg.registryV1 as Hex] : [])];

  async function openWindow(maxValue: bigint): Promise<string> {
    const res = await fetch(`${cfg.rest}/cosmos/auth/v1beta1/accounts/${account.cosmos}`);
    if (!res.ok) throw new Error(`relayer account query failed (HTTP ${res.status})`);
    const acc = ((await res.json()) as { account?: Record<string, any> }).account ?? {};
    const base = acc.base_account ?? acc;
    const msg = openEvmWindowMsg({
      sender: account.cosmos,
      blocks: BigInt(cfg.windowBlocks),
      maxTxs: BigInt(cfg.windowTxs),
      maxValue,
      allowedTargets: targets,
    });
    const signer = new EthNativeSigner(account, { signMode: "hybrid", rest: cfg.rest });
    const transport = await StargateClient.connect(cfg.rpc);
    try {
      const out = await signer.signAndBroadcast(transport, {
        chainId: cfg.chainId,
        accountNumber: BigInt(base.account_number ?? 0),
        sequence: BigInt(base.sequence ?? 0),
        fee: NATIVE_FEE,
        messages: [msg],
      });
      return out.transactionHash;
    } finally {
      transport.disconnect();
    }
  }

  return {
    configured: true,
    contract: cfg.registryV2,

    async message(acct, nativeTxHash) {
      return publicClient.readContract({ address: registry, abi: REGISTRY_V2_ABI, functionName: "message", args: [acct as Hex, hash32(nativeTxHash)] });
    },

    async record(acct, nativeTxHash, signature) {
      const tx = hash32(nativeTxHash);
      if (await publicClient.readContract({ address: registry, abi: REGISTRY_V2_ABI, functionName: "isRecorded", args: [tx] })) {
        return { status: "already-recorded", contract: cfg.registryV2 };
      }
      const args = [acct as Hex, tx, `0x${Buffer.from(signature).toString("hex")}` as Hex] as const;

      // 1. Let the contract judge it first: plain eth_call, nothing sent.
      let gas: bigint;
      try {
        await publicClient.simulateContract({ address: registry, abi: REGISTRY_V2_ABI, functionName: "recordSurvivor", args, account: relayer });
        gas = ((await publicClient.estimateContractGas({ address: registry, abi: REGISTRY_V2_ABI, functionName: "recordSurvivor", args, account: relayer })) * 5n) / 4n;
      } catch (e) {
        const revert = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
        if (revert instanceof ContractFunctionRevertedError && revert.data?.errorName) {
          return { status: "refused", contract: cfg.registryV2, error: revert.data.errorName, args: (revert.data.args ?? []).map(String) };
        }
        throw e;
      }

      // 2. An EVM window that admits this call (opened only now, only if needed).
      const fees = await publicClient.estimateFeesPerGas();
      const maxFeePerGas = fees.maxFeePerGas < MAX_FEE_CAP ? fees.maxFeePerGas : MAX_FEE_CAP;
      const maxPriorityFeePerGas = fees.maxPriorityFeePerGas < maxFeePerGas ? fees.maxPriorityFeePerGas : maxFeePerGas;
      const perTx = evmWindowCost({ gas, maxFeePerGas });
      const w = await evmWindowStatus({ rest: cfg.rest, address: account.cosmos });
      const targetsOk = w.found && (w.allowedTargets.length === 0 || w.allowedTargets.some((t) => t.toLowerCase() === registry.toLowerCase()));
      let windowTxHash: string | undefined;
      if (!w.live || !targetsOk || w.remainingTxs < 1n || w.remainingValue < perTx) {
        windowTxHash = await openWindow(perTx * BigInt(cfg.windowTxs));
      }

      // 3. Relay. The receipt and the contract's event are the result.
      const evmTxHash = await wallet.writeContract({ address: registry, abi: REGISTRY_V2_ABI, functionName: "recordSurvivor", args, gas, maxFeePerGas, maxPriorityFeePerGas });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: evmTxHash, timeout: 90_000 });
      if (receipt.status !== "success") throw new Error(`recordSurvivor reverted in EVM tx ${evmTxHash}`);
      const log = receipt.logs.find((l) => l.address.toLowerCase() === registry.toLowerCase());
      if (!log) throw new Error(`no SurvivorVerified event in EVM tx ${evmTxHash}`);
      const ev = decodeEventLog({ abi: REGISTRY_V2_ABI, eventName: "SurvivorVerified", data: log.data, topics: log.topics });
      return {
        status: "recorded",
        contract: cfg.registryV2,
        evmTxHash,
        blockNumber: receipt.blockNumber.toString(),
        event: {
          account: ev.args.account,
          nativeTxHash: ev.args.nativeTxHash,
          nonce: ev.args.nonce.toString(),
          index: ev.args.index.toString(),
          pqPubkeyHash: ev.args.pqPubkeyHash,
        },
        windowTxHash,
      };
    },
  };
}

export class V2Error extends Error {
  constructor(
    readonly code: "not-configured" | "session-expired" | "not-protected" | "busy" | "bad-request",
    message: string,
  ) {
    super(message);
  }
}

/**
 * Session glue: V2 is only offered for the session's own protected tx, and only after its V1
 * recording has settled (both use the relayer's EVM nonce).
 */
export function createV2Service(deps: { sessions: SessionStore; store: SurvivorStore; relay: V2Relay; chainId: string }) {
  function entryFor(sessionId: unknown) {
    if (!deps.relay.configured) throw new V2Error("not-configured", "V2 is not set up on this server");
    if (typeof sessionId !== "string") throw new V2Error("bad-request", "sessionId required");
    const s = deps.sessions.get(sessionId);
    if (!s) throw new V2Error("session-expired", "this visit's session has expired; start Act 3 again");
    if (!s.txHash) throw new V2Error("not-protected", "this session has no protected transaction yet");
    const e = deps.store.get(s.txHash);
    if (!e) throw new V2Error("not-protected", "this session has no protected transaction yet");
    return e;
  }

  return {
    configured: deps.relay.configured,
    contract: deps.relay.contract ?? null,

    /** The text the survivor signs, read from the contract itself. */
    async prepare(sessionId: unknown) {
      const e = entryFor(sessionId);
      const message = await deps.relay.message(e.evmAddress, e.txHash);
      return { contract: deps.relay.contract!, chainId: deps.chainId, account: e.evmAddress, qorAddress: e.qorAddress, nativeTxHash: e.txHash, message };
    },

    /** Relay the survivor's ML-DSA-87 signature (base64, as QoreX returns it) to the contract. */
    async record(sessionId: unknown, pqSignatureB64: unknown): Promise<V2Outcome> {
      const e = entryFor(sessionId);
      if (typeof pqSignatureB64 !== "string" || !/^[A-Za-z0-9+/=]+$/.test(pqSignatureB64)) {
        throw new V2Error("bad-request", "signature must be the base64 ML-DSA-87 signature from QoreX");
      }
      const sig = Buffer.from(pqSignatureB64, "base64");
      if (sig.length < 32 || sig.length > 8192) throw new V2Error("bad-request", "that isn't an ML-DSA-87 signature");
      if (e.recording.status === "pending" || e.recording.status === "recording") {
        throw new V2Error("busy", "the V1 record for this tx is still being written; try again in a few seconds");
      }
      return deps.relay.record(e.evmAddress, e.txHash, sig);
    },
  };
}

export type V2Service = ReturnType<typeof createV2Service>;
