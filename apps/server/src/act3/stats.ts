/**
 * Survivors counter, read from the chain (SurvivorRegistry events), not from
 * the server's own files, so it survives restarts and anyone can recount it.
 * Our own test accounts are left out of the wallet count, and the UI says so.
 */
import { createPublicClient, defineChain, http, parseAbiItem, type Hex } from "viem";
import { REGISTRY_ABI } from "./recorder.js";

const RECORDED = parseAbiItem("event SurvivorRecorded(bytes32 indexed txHash, address indexed survivorEvm, string qorAddress, uint256 index)");

export interface SurvivorStats {
  registry: string;
  /** count() on the contract: every record, including our tests. */
  records: number;
  /** Distinct qor1 addresses recorded, minus our own test accounts. */
  wallets: number;
  /** How many of our own test accounts were left out. */
  excludedWallets: number;
  scannedToBlock: string;
  checkedAt: string;
}

export interface StatsConfig {
  evmRpc: string;
  evmChainId: number;
  registry: string;
  fromBlock: bigint;
  /** qor1 addresses of our own test accounts (demo account). */
  exclude: string[];
  chunk?: bigint;
  cacheMs?: number;
}

export function survivorStats(cfg: StatsConfig) {
  const chain = defineChain({
    id: cfg.evmChainId,
    name: "QoreChain Diana",
    nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
    rpcUrls: { default: { http: [cfg.evmRpc] } },
  });
  const pc = createPublicClient({ chain, transport: http(cfg.evmRpc) });
  const chunk = cfg.chunk ?? 5_000n;
  const cacheMs = cfg.cacheMs ?? 30_000;
  const exclude = new Set(cfg.exclude.map((a) => a.toLowerCase()));

  const wallets = new Set<string>();
  let next = cfg.fromBlock; // first block not yet scanned
  let cached: SurvivorStats | undefined;
  let cachedAt = 0;
  let inFlight: Promise<SurvivorStats> | undefined;

  async function refresh(): Promise<SurvivorStats> {
    const latest = await pc.getBlockNumber();
    while (next <= latest) {
      const to = next + chunk - 1n < latest ? next + chunk - 1n : latest;
      const logs = await pc.getLogs({ address: cfg.registry as Hex, event: RECORDED, fromBlock: next, toBlock: to });
      for (const l of logs) if (l.args.qorAddress) wallets.add(l.args.qorAddress.toLowerCase());
      next = to + 1n;
    }
    const records = await pc.readContract({ address: cfg.registry as Hex, abi: REGISTRY_ABI, functionName: "count" });
    const excluded = [...wallets].filter((w) => exclude.has(w)).length;
    return {
      registry: cfg.registry,
      records: Number(records),
      wallets: wallets.size - excluded,
      excludedWallets: excluded,
      scannedToBlock: latest.toString(),
      checkedAt: new Date().toISOString(),
    };
  }

  return {
    async get(): Promise<SurvivorStats> {
      if (cached && Date.now() - cachedAt < cacheMs) return cached;
      inFlight ??= refresh()
        .then((s) => {
          cached = s;
          cachedAt = Date.now();
          return s;
        })
        .finally(() => {
          inFlight = undefined;
        });
      return inFlight;
    },
  };
}

export type SurvivorStatsSource = ReturnType<typeof survivorStats>;
