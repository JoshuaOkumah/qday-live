/**
 * Records a verified survivor in SurvivorRegistry on Diana's EVM lane.
 *
 * Every EVM tx on QoreChain needs a live EVM authorisation window, opened by a
 * hybrid-signed native message. Per CLAUDE.md §14 the server opens one ONLY
 * right before recording, never on a timer, and only when the current window
 * can't take one more record. The window is narrowed to the registry contract
 * (`allowedTargets`), so it can't be used to send funds anywhere else.
 */
import { StargateClient } from "@cosmjs/stargate";
import { EthNativeSigner, openEvmWindowMsg, unifiedAccountFromSeed, type UnifiedAccount } from "@qorechain/sdk";
import { evmWindowCost, evmWindowStatus } from "@qorechain/evm";
import { createPublicClient, createWalletClient, defineChain, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const REGISTRY_ABI = [
  {
    type: "function",
    name: "record",
    stateMutability: "nonpayable",
    inputs: [
      { name: "survivorEvm", type: "address" },
      { name: "qorAddress", type: "string" },
      { name: "txHash", type: "bytes32" },
    ],
    outputs: [],
  },
  { type: "function", name: "isRecorded", stateMutability: "view", inputs: [{ name: "txHash", type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "count", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
] as const;

export interface SurvivorInput {
  qorAddress: string;
  evmAddress: string;
  /** Native tx hash, 64 hex chars. */
  txHash: string;
}

export interface RecordOutcome {
  /** EVM tx hash of the record() call; absent when the registry already had this tx. */
  evmTxHash?: string;
  alreadyRecorded: boolean;
  /** Native tx that opened a window for this record, if one was needed. */
  windowTxHash?: string;
}

export interface SurvivorRecorder {
  readonly configured: boolean;
  readonly contract?: string;
  record(s: SurvivorInput): Promise<RecordOutcome>;
}

export const notConfiguredRecorder: SurvivorRecorder = {
  configured: false,
  record: () => Promise.reject(new Error("recording is not configured on this server")),
};

export interface RecorderConfig {
  verifierPrivateKey: string; // 0x + 64 hex
  verifierRecoveryCode: string; // QRC1-…
  registry: string; // 0x…
  chainId: string; // qorechain-diana
  evmChainId: number; // 9800
  rest: string;
  rpc: string;
  evmRpc: string;
  windowBlocks: number;
  windowTxs: number;
}

const RECORD_GAS = 300_000n;
/** Cap on the EVM fee per gas (wei). Diana's base fee is ~100 gwei; tools set ~2x. */
const MAX_FEE_CAP = 250_000_000_000n;
const NATIVE_FEE = { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" };

export function qoreChainRecorder(cfg: RecorderConfig): SurvivorRecorder {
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
  const wallet = createWalletClient({ account: privateKeyToAccount(cfg.verifierPrivateKey as Hex), chain, transport: http(cfg.evmRpc) });
  const registry = cfg.registry as Hex;

  async function openWindow(maxValue: bigint): Promise<string> {
    const res = await fetch(`${cfg.rest}/cosmos/auth/v1beta1/accounts/${account.cosmos}`);
    if (!res.ok) throw new Error(`verifier account query failed (HTTP ${res.status})`);
    const acc = ((await res.json()) as { account?: Record<string, any> }).account ?? {};
    const base = acc.base_account ?? acc;
    const msg = openEvmWindowMsg({
      sender: account.cosmos,
      blocks: BigInt(cfg.windowBlocks),
      maxTxs: BigInt(cfg.windowTxs),
      maxValue,
      allowedTargets: [registry],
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
    contract: cfg.registry,
    async record(s) {
      const hash32 = `0x${s.txHash.toLowerCase()}` as Hex;
      if (await publicClient.readContract({ address: registry, abi: REGISTRY_ABI, functionName: "isRecorded", args: [hash32] })) {
        return { alreadyRecorded: true };
      }

      const fees = await publicClient.estimateFeesPerGas();
      const maxFeePerGas = fees.maxFeePerGas < MAX_FEE_CAP ? fees.maxFeePerGas : MAX_FEE_CAP;
      const maxPriorityFeePerGas = fees.maxPriorityFeePerGas < maxFeePerGas ? fees.maxPriorityFeePerGas : maxFeePerGas;
      const perTx = evmWindowCost({ gas: RECORD_GAS, maxFeePerGas });

      // Open a window only if the current one can't admit this record.
      const w = await evmWindowStatus({ rest: cfg.rest, address: account.cosmos });
      const targetsOk = w.found && (w.allowedTargets.length === 0 || w.allowedTargets.some((t) => t.toLowerCase() === registry.toLowerCase()));
      let windowTxHash: string | undefined;
      if (!w.live || !targetsOk || w.remainingTxs < 1n || w.remainingValue < perTx) {
        windowTxHash = await openWindow(perTx * BigInt(cfg.windowTxs));
      }

      // Opening advanced the nonce; viem reads the pending nonce itself.
      const evmTxHash = await wallet.writeContract({
        address: registry,
        abi: REGISTRY_ABI,
        functionName: "record",
        args: [s.evmAddress as Hex, s.qorAddress, hash32],
        gas: RECORD_GAS,
        maxFeePerGas,
        maxPriorityFeePerGas,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: evmTxHash, timeout: 90_000 });
      if (receipt.status !== "success") throw new Error(`record() reverted in EVM tx ${evmTxHash}`);
      return { evmTxHash, alreadyRecorded: false, windowTxHash };
    },
  };
}
