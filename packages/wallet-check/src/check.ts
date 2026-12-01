/**
 * "Is my wallet protected?" for any qor1 address: three read-only Diana REST
 * queries, proxied because the REST gateway sends no CORS headers. No signing,
 * no keys. Every answer is derived only from the chain's replies, and the replies
 * are returned verbatim so the page can show them.
 *
 *   1. public key exposed?   /cosmos/auth/v1beta1/accounts/{addr} → account.pub_key
 *   2. post-quantum key?     /qorechain/pqc/v1/account/{addr}      → found, algorithm, possession_proven
 *   3. EVM window open now?  /qorechain/pqc/v1/evm_window/{addr}   → live
 */
import { fromBech32 } from "@cosmjs/encoding";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface RawReply {
  url: string;
  status: number;
  body: unknown;
}

export interface WalletCheck {
  address: string;
  network: { name: string; chainId: string; rest: string };
  checkedAt: string;
  publicKey: { accountOnChain: boolean; exposed: boolean; type: string | null };
  pqcKey: {
    registered: boolean;
    algorithm: string | null;
    keyType: string | null;
    /** null when the chain's reply doesn't say. */
    possessionProven: boolean | null;
    sinceHeight: string | null;
  };
  evmWindow: { open: boolean; expiryHeight: string | null; remainingBlocks: string | null; remainingTxs: string | null };
  /** Protected = a post-quantum key is registered, so the chain requires the hybrid signature and refuses a key swap. */
  protected: boolean;
  raw: { account: RawReply; pqcKey: RawReply; evmWindow: RawReply };
}

export class WalletCheckError extends Error {
  constructor(
    readonly code: "bad-address" | "network-unavailable",
    message: string,
  ) {
    super(message);
  }
}

/** A qor1 account address: bech32, prefix "qor", 20 bytes. */
export function isQorAddress(address: string): boolean {
  try {
    const { prefix, data } = fromBech32(address, 90); // explicit limit: 0.39's default (Infinity) is rejected by its bech32 library
    return prefix === "qor" && data.length === 20;
  } catch {
    return false;
  }
}

export interface WalletCheckerDeps {
  rest: string;
  chainId: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  /** Reuse a reply for this long (ms) so repeated checks don't hammer Diana. */
  cacheMs?: number;
  now?: () => number;
}

export function createWalletChecker(deps: WalletCheckerDeps) {
  const rest = deps.rest.replace(/\/+$/, "");
  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 12_000;
  const cacheMs = deps.cacheMs ?? 15_000;
  const now = deps.now ?? Date.now;
  const cache = new Map<string, { at: number; value: WalletCheck }>();

  async function get(path: string): Promise<RawReply> {
    const url = `${rest}${path}`;
    let res: Response;
    try {
      res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } });
    } catch (e) {
      throw new WalletCheckError("network-unavailable", `Diana didn't answer (${(e as Error).name})`);
    }
    if (res.status >= 500) throw new WalletCheckError("network-unavailable", `Diana answered HTTP ${res.status}`);
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      throw new WalletCheckError("network-unavailable", `Diana's reply to ${path} wasn't JSON (HTTP ${res.status})`);
    }
    return { url, status: res.status, body };
  }

  async function check(address: string): Promise<WalletCheck> {
    if (!isQorAddress(address)) throw new WalletCheckError("bad-address", "that isn't a qor1 account address");
    const hit = cache.get(address);
    if (hit && now() - hit.at < cacheMs) return hit.value;

    const enc = encodeURIComponent(address);
    const [account, pqcKey, evmWindow] = await Promise.all([
      get(`/cosmos/auth/v1beta1/accounts/${enc}`),
      get(`/qorechain/pqc/v1/account/${enc}`),
      get(`/qorechain/pqc/v1/evm_window/${enc}`),
    ]);

    // 1. Account and public key. 404 / code 5 = the chain has never seen this address.
    const accBody = account.body as { account?: { pub_key?: { "@type"?: string } | null } } | null;
    const accountOnChain = account.status === 200 && !!accBody?.account;
    if (!accountOnChain && account.status !== 404) {
      throw new WalletCheckError("network-unavailable", `unexpected account reply (HTTP ${account.status})`);
    }
    const pub = accBody?.account?.pub_key ?? null;

    // 2. Post-quantum key.
    if (pqcKey.status !== 200) throw new WalletCheckError("network-unavailable", `unexpected PQC key reply (HTTP ${pqcKey.status})`);
    const pq = pqcKey.body as {
      found?: boolean;
      account?: { algorithm_name?: string; key_type?: string; possession_proven?: boolean; created_at_height?: string } | null;
    };
    const registered = pq?.found === true;

    // 3. EVM window.
    if (evmWindow.status !== 200) throw new WalletCheckError("network-unavailable", `unexpected EVM window reply (HTTP ${evmWindow.status})`);
    const w = evmWindow.body as { found?: boolean; live?: boolean; expiry_height?: string; remaining_blocks?: string; remaining_txs?: string };
    const open = w?.live === true;

    const value: WalletCheck = {
      address,
      network: { name: "diana testnet", chainId: deps.chainId, rest },
      checkedAt: new Date(now()).toISOString(),
      publicKey: { accountOnChain, exposed: !!pub, type: pub?.["@type"] ?? null },
      pqcKey: {
        registered,
        algorithm: registered ? (pq.account?.algorithm_name ?? null) : null,
        keyType: registered ? (pq.account?.key_type ?? null) : null,
        possessionProven: registered && typeof pq.account?.possession_proven === "boolean" ? pq.account.possession_proven : null,
        sinceHeight: registered ? (pq.account?.created_at_height ?? null) : null,
      },
      evmWindow: {
        open,
        expiryHeight: open ? (w.expiry_height ?? null) : null,
        remainingBlocks: open ? (w.remaining_blocks ?? null) : null,
        remainingTxs: open ? (w.remaining_txs ?? null) : null,
      },
      protected: registered,
      raw: { account, pqcKey, evmWindow },
    };
    cache.set(address, { at: now(), value });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    return value;
  }

  return { check };
}

export type WalletChecker = ReturnType<typeof createWalletChecker>;
