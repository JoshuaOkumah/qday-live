/** Client for the Q-Day Live server. Shapes mirror apps/server/src/act2/service.ts. */

const BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

export interface TxResponse {
  code: number;
  codespace: string;
  raw_log: string;
  txhash: string;
  height: string;
}

export type Verdict = "refused" | "accepted" | "pending";

export interface Act2Sent {
  message: string;
  from: string;
  /** Transfer only. */
  to?: string;
  amount?: string;
  /** Takeover only: which key the thief tried to register. */
  newKey?: string;
  memo: string;
  signatures: string;
  pqSignatureAttached: boolean;
  bytes?: number;
}

/** One classic-only attempt and Diana's answer. */
export interface Act2Attempt {
  sent: Act2Sent;
  response: TxResponse;
  included: TxResponse | null;
  verdict: Verdict;
  pqRelated: boolean;
  txUrl: string | null;
}

/** Top-level fields = the takeover attempt (swap in the thief's ML-DSA-87 key); `transfer` = the MsgSend tried after it. */
export interface Act2Result extends Act2Attempt {
  kind: "takeover";
  id: string;
  ranAt: string;
  network: { name: string; chainId: string; rest: string };
  demo: {
    address: string;
    pqcKey: { registered: boolean; algorithm?: string; keyType?: string; sinceHeight?: string };
  };
  attacker: { address: string };
  transfer: Act2Attempt | null;
}

export interface Act2Run {
  result: Act2Result;
  cached: boolean;
  ageMs: number;
}

export type Act2ErrorCode =
  | "not-configured"
  | "demo-account-missing"
  | "pqc-key-missing"
  | "demo-account-unfunded"
  | "network-unavailable"
  | "rate-limited"
  | "server-unreachable"
  | "internal";

export class ApiError extends Error {
  constructor(
    readonly code: Act2ErrorCode,
    message: string,
    readonly lastKnown: Act2Run | null = null,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 60_000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new ApiError("server-unreachable", "our server didn't answer (it may be waking up)");
  }
  let body: any;
  try {
    body = await res.json();
  } catch {
    throw new ApiError("server-unreachable", `our server sent an unexpected reply (HTTP ${res.status})`);
  }
  if (!res.ok) {
    throw new ApiError(body?.error ?? "internal", body?.message ?? `HTTP ${res.status}`, body?.lastKnown ?? null);
  }
  return body as T;
}

/** Wake the (possibly sleeping) server early. Never throws. */
export async function pingHealth(): Promise<boolean> {
  try {
    await request<{ ok: boolean }>("/api/health", undefined, 45_000);
    return true;
  } catch {
    return false;
  }
}

export const act2Attack = () => request<Act2Run>("/api/act2/attack", { method: "POST" }, 90_000);

export async function act2Latest(): Promise<Act2Run | null> {
  try {
    return (await request<{ latest: Act2Run | null }>("/api/act2/latest", undefined, 45_000)).latest;
  } catch {
    return null;
  }
}

/* ---------- Act 3 (shapes mirror apps/server/src/act3) ---------- */

export interface Act3Session {
  sessionId: string;
  nonce: string;
  memo: string;
  expiresAt: string;
}

export interface Act3Check {
  id: "included" | "pq-present" | "pq-verified" | "tier" | "memo" | "self-send";
  label: string;
  pass: boolean;
  detail: string;
}

export type RecordingStatus = "not-configured" | "pending" | "recording" | "recorded" | "failed";

export interface Survivor {
  txHash: string;
  qorAddress: string;
  evmAddress: string;
  height: string;
  verifiedAt: string;
  recording: {
    status: RecordingStatus;
    evmTxHash?: string;
    windowTxHash?: string;
    alreadyRecorded?: boolean;
    error?: string;
    updatedAt: string;
  };
}

export interface Act3Verify {
  protected: boolean;
  checks: Act3Check[];
  tx: {
    txHash: string;
    height: string;
    code: number;
    memo: string;
    signer: string | null;
    tier: string;
    pqLayer: { present: boolean; verified: boolean | null; count: number; reason: string | null };
  };
  txUrl: string;
  survivor: Survivor | null;
  registry: string | null;
}

export class Act3ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function act3Request<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new Act3ApiError("server-unreachable", "our server didn't answer (it may be waking up)");
  }
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Act3ApiError(json?.error ?? "internal", json?.message ?? `HTTP ${res.status}`);
  return json as T;
}

export const createAct3Session = () => act3Request<Act3Session>("/api/sessions", {});

/** Verify; a just-broadcast tx may take a few seconds to be readable, so "tx-not-found" is retried for ~45 s. */
export async function verifyAct3(sessionId: string, txHash: string): Promise<Act3Verify> {
  const deadline = Date.now() + 45_000;
  for (;;) {
    try {
      return await act3Request<Act3Verify>("/api/act3/verify", { sessionId, txHash });
    } catch (e) {
      if (e instanceof Act3ApiError && e.code === "tx-not-found" && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }
      throw e;
    }
  }
}

export const getSurvivor = (txHash: string) => act3Request<Survivor>(`/api/act3/survivor/${txHash}`);
export const retrySurvivor = (txHash: string) => act3Request<Survivor>(`/api/act3/survivor/${txHash}/retry`, {});

/* ---------- Survivors counter (read from the chain by the server) ---------- */

export interface SurvivorStats {
  registry: string;
  records: number;
  wallets: number;
  excludedWallets: number;
  scannedToBlock: string;
  checkedAt: string;
}

/** Null when unavailable: the counter is then simply not shown, never guessed. */
export async function getSurvivorStats(): Promise<SurvivorStats | null> {
  try {
    const res = await fetch(`${BASE}/api/survivors`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return null;
    return (await res.json()) as SurvivorStats;
  } catch {
    return null;
  }
}

/* ---------- "Is my wallet protected?" (server proxies Diana's REST; read-only) ---------- */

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
  pqcKey: { registered: boolean; algorithm: string | null; keyType: string | null; possessionProven: boolean | null; sinceHeight: string | null };
  evmWindow: { open: boolean; expiryHeight: string | null; remainingBlocks: string | null; remainingTxs: string | null };
  protected: boolean;
  raw: { account: RawReply; pqcKey: RawReply; evmWindow: RawReply };
}

export type WalletCheckErrorCode = "bad-address" | "network-unavailable" | "rate-limited" | "server-unreachable" | "not-configured" | "internal";

export class WalletCheckError extends Error {
  constructor(
    readonly code: WalletCheckErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export async function checkWallet(address: string): Promise<WalletCheck> {
  try {
    return await request<WalletCheck>(`/api/wallet/${encodeURIComponent(address)}`, undefined, 60_000);
  } catch (e) {
    if (e instanceof ApiError) throw new WalletCheckError(e.code as WalletCheckErrorCode, e.message);
    throw new WalletCheckError("internal", String(e));
  }
}

// ---- Act 3, V2: the contract checks the survivor's own ML-DSA-87 signature ----------

export interface V2Status {
  configured: boolean;
  contract: string | null;
}

export interface V2Prepared {
  contract: string;
  chainId: string;
  account: string;
  qorAddress: string;
  nativeTxHash: string;
  /** The text to sign, read from the contract itself. */
  message: string;
}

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
  | { status: "refused"; contract: string; error: string; args: string[] };

/** Whether this server relays V2 records. Never throws: unknown = off. */
export async function getV2Status(): Promise<V2Status> {
  try {
    return await request<V2Status>("/api/act3/v2", undefined, 20_000);
  } catch {
    return { configured: false, contract: null };
  }
}

export async function prepareV2(sessionId: string): Promise<V2Prepared> {
  return request<V2Prepared>("/api/act3/v2/prepare", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId }),
  });
}

export async function recordV2(sessionId: string, pqSignature: string): Promise<V2Outcome> {
  return request<V2Outcome>(
    "/api/act3/v2/record",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, pqSignature }) },
    150_000,
  );
}
