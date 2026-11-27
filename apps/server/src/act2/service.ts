/**
 * Act 2: broadcast a classic-only MsgSend from the demo account (which has a
 * registered ML-DSA-87 key) and report Diana's real answer.
 *
 * Honesty rules enforced here:
 * - the verdict comes only from the chain's `code` (CheckTx, then the block result);
 * - a refusal that does not mention the post-quantum layer is flagged
 *   (`pqRelated: false`) so the UI never claims a PQ refusal it didn't get;
 * - cached results always carry their own time and hash.
 */
import { readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import type { Act2Config } from "../config.js";
import { NetworkError, type DianaClient, type TxResponse } from "../diana.js";
import { classicKeyFromPrivate, forgeClassicOnlySend, type ClassicKey, type ForgedSend } from "./attacker.js";

export type Verdict = "refused" | "accepted" | "pending";

export interface Act2Result {
  id: string;
  ranAt: string;
  network: { name: "diana testnet"; chainId: string; rest: string };
  demo: {
    address: string;
    pqcKey: { registered: boolean; algorithm?: string; keyType?: string; sinceHeight?: string };
  };
  attacker: { address: string };
  sent: ForgedSend["summary"];
  /** Diana's answer to the broadcast (CheckTx), verbatim. */
  response: TxResponse;
  /** If CheckTx passed: the block result read back, or null if not found in time. */
  included: TxResponse | null;
  verdict: Verdict;
  /** True when the chain's log mentions the post-quantum layer. */
  pqRelated: boolean;
  /** REST link to the chain's record; only when the tx is actually in a block. */
  txUrl: string | null;
}

export class Act2Error extends Error {
  constructor(
    readonly code:
      | "not-configured"
      | "demo-account-missing"
      | "pqc-key-missing"
      | "demo-account-unfunded"
      | "network-unavailable",
    message: string,
  ) {
    super(message);
  }
}

export interface Act2Run {
  result: Act2Result;
  cached: boolean;
  ageMs: number;
}

export interface Act2Service {
  /** Run (or reuse a very recent) real attack. Throws Act2Error before broadcasting if a precondition fails. */
  attack(): Promise<Act2Run>;
  /** Latest real result, if any, for instant display while the server wakes. */
  latest(): Promise<Act2Run | undefined>;
}

const PQ_WORDS = /pqc|post[- ]?quantum|hybrid|dilithium|ml-?dsa/i;
const SEQUENCE_MISMATCH = 32;

export interface Act2Deps {
  config: Act2Config;
  chainId: string;
  rest: string;
  diana: DianaClient;
  now?: () => number;
  /** Wait between block-inclusion polls. */
  sleep?: (ms: number) => Promise<void>;
  inclusionPolls?: number;
}

export function createAct2Service(deps: Act2Deps): Act2Service {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const polls = deps.inclusionPolls ?? 8;
  const { config, diana } = deps;

  let key: ClassicKey | undefined;
  if (config.demoPrivateKey) key = classicKeyFromPrivate(config.demoPrivateKey);

  let latest: Act2Result | undefined;
  let inFlight: Promise<Act2Run> | undefined;
  let loaded = false;

  async function loadCache() {
    if (loaded) return;
    loaded = true;
    if (!config.cacheFile) return;
    try {
      latest = JSON.parse(await readFile(config.cacheFile, "utf8")) as Act2Result;
    } catch {
      /* no cache yet */
    }
  }

  async function saveCache(r: Act2Result) {
    latest = r;
    if (!config.cacheFile) return;
    try {
      await writeFile(config.cacheFile, JSON.stringify(r, null, 2));
    } catch {
      /* cache is best effort */
    }
  }

  const run = (r: Act2Result): Act2Run => ({ result: r, cached: false, ageMs: now() - Date.parse(r.ranAt) });

  async function readBack(hash: string): Promise<TxResponse | null> {
    for (let i = 0; i < polls; i++) {
      await sleep(2_500);
      const tx = await diana.getTx(hash).catch(() => undefined);
      if (tx) return tx;
    }
    return null;
  }

  async function execute(): Promise<Act2Run> {
    if (!key || !config.attackerAddress) {
      throw new Act2Error("not-configured", "Act 2 demo account is not configured on this server");
    }
    const k = key;
    try {
      const pqc = await diana.getPqcAccount(k.address);
      if (!pqc.found) {
        throw new Act2Error("pqc-key-missing", "the demo account has no registered ML-DSA-87 key, so the test would prove nothing");
      }
      const fee = BigInt(config.feeUqor);
      const balance = await diana.getBalanceUqor(k.address);
      if (balance < fee + 1n) {
        throw new Act2Error("demo-account-unfunded", "the demo account needs test QOR from the faucet");
      }

      let response: TxResponse | undefined;
      let forged: ForgedSend | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        const account = await diana.getAccount(k.address);
        if (!account) throw new Act2Error("demo-account-missing", "the demo account does not exist on Diana yet");
        forged = forgeClassicOnlySend({
          key: k,
          chainId: deps.chainId,
          accountNumber: account.accountNumber,
          sequence: account.sequence,
          toAddress: config.attackerAddress!,
          amountUqor: "1",
          feeUqor: config.feeUqor,
          gasLimit: config.gasLimit,
          memo: `QDAYLIVE v1 act2 classic-only ${randomBytes(4).toString("hex")}`,
        });
        response = await diana.broadcastSync(forged.txBytes);
        // Retry once only for a stale nonce; any other answer is final.
        if (!(response.codespace === "sdk" && response.code === SEQUENCE_MISMATCH)) break;
      }

      let included: TxResponse | null = null;
      let verdict: Verdict = "refused";
      if (response!.code === 0) {
        included = await readBack(response!.txhash);
        verdict = included === null ? "pending" : included.code === 0 ? "accepted" : "refused";
      }
      const finalLog = included?.raw_log ?? response!.raw_log;

      const result: Act2Result = {
        id: randomBytes(8).toString("hex"),
        ranAt: new Date(now()).toISOString(),
        network: { name: "diana testnet", chainId: deps.chainId, rest: deps.rest },
        demo: {
          address: k.address,
          pqcKey: { registered: true, algorithm: pqc.algorithmName, keyType: pqc.keyType, sinceHeight: pqc.createdAtHeight },
        },
        attacker: { address: config.attackerAddress },
        sent: forged!.summary,
        response: response!,
        included,
        verdict,
        pqRelated: verdict === "refused" && PQ_WORDS.test(finalLog),
        txUrl: included ? `${deps.rest}/cosmos/tx/v1beta1/txs/${included.txhash}` : null,
      };
      await saveCache(result);
      return run(result);
    } catch (e) {
      if (e instanceof NetworkError) throw new Act2Error("network-unavailable", e.message);
      throw e;
    }
  }

  return {
    async attack() {
      await loadCache();
      if (latest && now() - Date.parse(latest.ranAt) < config.reuseMs) {
        return { result: latest, cached: true, ageMs: now() - Date.parse(latest.ranAt) };
      }
      // One broadcast at a time: concurrent visitors share it (and the account nonce stays sane).
      inFlight ??= execute().finally(() => {
        inFlight = undefined;
      });
      return inFlight;
    },
    async latest() {
      await loadCache();
      if (!latest) return undefined;
      return { result: latest, cached: true, ageMs: now() - Date.parse(latest.ranAt) };
    },
  };
}
