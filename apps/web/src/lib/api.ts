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

export interface Act2Result {
  id: string;
  ranAt: string;
  network: { name: string; chainId: string; rest: string };
  demo: {
    address: string;
    pqcKey: { registered: boolean; algorithm?: string; keyType?: string; sinceHeight?: string };
  };
  attacker: { address: string };
  sent: {
    message: string;
    from: string;
    to: string;
    amount: string;
    memo: string;
    signatures: string;
    pqSignatureAttached: boolean;
    bytes: number;
  };
  response: TxResponse;
  included: TxResponse | null;
  verdict: Verdict;
  pqRelated: boolean;
  txUrl: string | null;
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
