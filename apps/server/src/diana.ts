/**
 * Minimal REST client for QoreChain (Diana testnet). Only endpoints checked
 * against the live node are used:
 *   GET  /cosmos/auth/v1beta1/accounts/{addr}
 *   GET  /cosmos/bank/v1beta1/balances/{addr}/by_denom?denom=uqor
 *   GET  /qorechain/pqc/v1/account/{addr}
 *   POST /cosmos/tx/v1beta1/txs           (BROADCAST_MODE_SYNC)
 *   GET  /cosmos/tx/v1beta1/txs/{hash}
 */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface AuthAccount {
  accountNumber: bigint;
  sequence: bigint;
  pubKeyType?: string;
}

export interface PqcAccount {
  found: boolean;
  algorithmName?: string;
  keyType?: string;
  createdAtHeight?: string;
}

/** The chain's broadcast/tx answer, kept as the node sent it. */
export interface TxResponse {
  code: number;
  codespace: string;
  raw_log: string;
  txhash: string;
  height: string;
}

export class NetworkError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export interface DianaClient {
  getAccount(address: string): Promise<AuthAccount | undefined>;
  getBalanceUqor(address: string): Promise<bigint>;
  getPqcAccount(address: string): Promise<PqcAccount>;
  broadcastSync(txBytes: Uint8Array): Promise<TxResponse>;
  /** Undefined when the node doesn't know the tx (not in a block, or not yet). */
  getTx(hash: string): Promise<TxResponse | undefined>;
}

export function dianaClient(rest: string, fetchImpl: FetchLike = fetch, timeoutMs = 15_000): DianaClient {
  const base = rest.replace(/\/+$/, "");

  async function call(path: string, init?: RequestInit): Promise<{ status: number; body: any }> {
    let res: Response;
    try {
      res = await fetchImpl(`${base}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      throw new NetworkError(`network unavailable: ${(e as Error).message}`);
    }
    let body: any;
    try {
      body = await res.json();
    } catch {
      throw new NetworkError(`unexpected non-JSON reply (HTTP ${res.status})`, res.status);
    }
    return { status: res.status, body };
  }

  const toTxResponse = (r: any): TxResponse => ({
    code: Number(r?.code ?? 0),
    codespace: String(r?.codespace ?? ""),
    raw_log: String(r?.raw_log ?? ""),
    txhash: String(r?.txhash ?? ""),
    height: String(r?.height ?? "0"),
  });

  return {
    async getAccount(address) {
      const { status, body } = await call(`/cosmos/auth/v1beta1/accounts/${encodeURIComponent(address)}`);
      if (status === 404 || body?.code === 5) return undefined;
      if (status !== 200) throw new NetworkError(`account query failed (HTTP ${status})`, status);
      const a = body.account ?? {};
      return {
        accountNumber: BigInt(a.account_number ?? 0),
        sequence: BigInt(a.sequence ?? 0),
        pubKeyType: a.pub_key?.["@type"],
      };
    },

    async getBalanceUqor(address) {
      const { status, body } = await call(
        `/cosmos/bank/v1beta1/balances/${encodeURIComponent(address)}/by_denom?denom=uqor`,
      );
      if (status !== 200) throw new NetworkError(`balance query failed (HTTP ${status})`, status);
      return BigInt(body?.balance?.amount ?? 0);
    },

    async getPqcAccount(address) {
      const { status, body } = await call(`/qorechain/pqc/v1/account/${encodeURIComponent(address)}`);
      if (status === 404) return { found: false };
      if (status !== 200) throw new NetworkError(`PQC key query failed (HTTP ${status})`, status);
      return {
        found: body?.found === true,
        algorithmName: body?.account?.algorithm_name,
        keyType: body?.account?.key_type,
        createdAtHeight: body?.account?.created_at_height,
      };
    },

    async broadcastSync(txBytes) {
      const { status, body } = await call("/cosmos/tx/v1beta1/txs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tx_bytes: Buffer.from(txBytes).toString("base64"), mode: "BROADCAST_MODE_SYNC" }),
      });
      if (body?.tx_response) return toTxResponse(body.tx_response);
      // A gRPC-gateway error (e.g. undecodable tx) is still the chain's answer: keep it verbatim.
      if (typeof body?.code === "number") {
        return { code: body.code, codespace: "", raw_log: String(body.message ?? ""), txhash: "", height: "0" };
      }
      throw new NetworkError(`broadcast failed (HTTP ${status})`, status);
    },

    async getTx(hash) {
      const { status, body } = await call(`/cosmos/tx/v1beta1/txs/${encodeURIComponent(hash)}`);
      if (status === 404 || (status !== 200 && body?.code === 5)) return undefined;
      if (status !== 200) throw new NetworkError(`tx query failed (HTTP ${status})`, status);
      return toTxResponse(body.tx_response);
    },
  };
}
