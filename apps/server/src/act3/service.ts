/**
 * Act 3: verify the visitor's own hybrid-signed tx, then record them.
 *
 * Honesty rules enforced here:
 * - "protected" only when every check in checks.ts passes on what the chain returned;
 * - "recorded" only after the EVM receipt (or the registry saying it already has it);
 * - a recording failure never undoes "protected": it becomes "failed" with a retry.
 */
import { qoreAddresses } from "@qorechain/sdk";
import type { InspectedTransaction } from "@qorechain/qoresign/network";
import { isProtected, protectionChecks, type Check } from "./checks.js";
import type { SurvivorRecorder } from "./recorder.js";
import { memoFor, type SessionStore } from "./sessions.js";
import type { Recording, SurvivorEntry, SurvivorStore } from "./store.js";

export class Act3Error extends Error {
  constructor(
    readonly code: "session-expired" | "session-used" | "bad-request" | "tx-not-found" | "network-unavailable" | "unknown-survivor",
    message: string,
  ) {
    super(message);
  }
}

export interface VerifyResult {
  protected: boolean;
  checks: Check[];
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
  survivor: SurvivorEntry | null;
  registry: string | null;
}

export interface Act3Deps {
  sessions: SessionStore;
  inspect: (txHash: string) => Promise<InspectedTransaction | undefined>;
  recorder: SurvivorRecorder;
  store: SurvivorStore;
  rest: string;
  now?: () => number;
}

const TXHASH_RE = /^[0-9A-Fa-f]{64}$/;

export function createAct3Service(deps: Act3Deps) {
  const { sessions, recorder, store } = deps;
  const now = deps.now ?? Date.now;
  const iso = () => new Date(now()).toISOString();

  // One EVM record at a time: the verifier's nonce must stay in order.
  let queue: Promise<void> = Promise.resolve();

  function setRecording(txHash: string, r: Omit<Recording, "updatedAt">) {
    const e = store.get(txHash);
    if (e) store.put({ ...e, recording: { ...r, updatedAt: iso() } });
  }

  function enqueue(entry: SurvivorEntry) {
    if (!recorder.configured) {
      setRecording(entry.txHash, { status: "not-configured" });
      return;
    }
    setRecording(entry.txHash, { status: "pending" });
    queue = queue.then(async () => {
      setRecording(entry.txHash, { status: "recording" });
      try {
        const out = await recorder.record({ qorAddress: entry.qorAddress, evmAddress: entry.evmAddress, txHash: entry.txHash });
        setRecording(entry.txHash, {
          status: "recorded",
          evmTxHash: out.evmTxHash,
          windowTxHash: out.windowTxHash,
          alreadyRecorded: out.alreadyRecorded,
        });
      } catch (e) {
        setRecording(entry.txHash, { status: "failed", error: e instanceof Error ? e.message.slice(0, 300) : String(e) });
      }
    });
  }

  return {
    createSession() {
      const s = sessions.create();
      return { sessionId: s.id, nonce: s.nonce, memo: memoFor(s.nonce), expiresAt: new Date(s.expiresAt).toISOString() };
    },

    async verify(sessionId: unknown, txHashRaw: unknown): Promise<VerifyResult> {
      if (typeof sessionId !== "string" || typeof txHashRaw !== "string" || !TXHASH_RE.test(txHashRaw)) {
        throw new Act3Error("bad-request", "sessionId and a 64-hex txHash are required");
      }
      const txHash = txHashRaw.toUpperCase();
      const session = sessions.get(sessionId);
      if (!session) throw new Act3Error("session-expired", "this session expired; start again");
      if (session.txHash && session.txHash !== txHash) {
        throw new Act3Error("session-used", "this session already has a protected transaction");
      }

      let tx: InspectedTransaction | undefined;
      try {
        tx = await deps.inspect(txHash);
      } catch (e) {
        throw new Act3Error("network-unavailable", `could not read the transaction from Diana: ${(e as Error).message}`);
      }
      if (!tx) throw new Act3Error("tx-not-found", "Diana doesn't know this transaction yet");

      const checks = protectionChecks(tx, session.nonce);
      const ok = isProtected(checks);
      let survivor: SurvivorEntry | null = null;
      if (ok) {
        sessions.bind(sessionId, txHash);
        survivor = store.get(txHash) ?? null;
        if (!survivor) {
          const qorAddress = tx.signer!.address;
          survivor = {
            txHash,
            qorAddress,
            evmAddress: qoreAddresses({ cosmos: qorAddress }).evm,
            height: tx.height.toString(),
            verifiedAt: iso(),
            recording: { status: "pending", updatedAt: iso() },
          };
          store.put(survivor);
          enqueue(survivor);
          survivor = store.get(txHash)!;
        }
      }

      return {
        protected: ok,
        checks,
        tx: {
          txHash: tx.txhash,
          height: tx.height.toString(),
          code: tx.code,
          memo: tx.memo,
          signer: tx.signer?.address ?? null,
          tier: tx.tier,
          pqLayer: {
            present: tx.pqLayer.present,
            verified: tx.pqLayer.verified ?? null,
            count: tx.pqLayer.count,
            reason: tx.pqLayer.reason ?? null,
          },
        },
        txUrl: `${deps.rest}/cosmos/tx/v1beta1/txs/${tx.txhash}`,
        survivor,
        registry: recorder.contract ?? null,
      };
    },

    survivor(txHash: string): SurvivorEntry {
      const e = store.get(txHash.toUpperCase());
      if (!e) throw new Act3Error("unknown-survivor", "no verified survivor with this tx hash");
      return e;
    },

    retry(txHash: string): SurvivorEntry {
      const e = this.survivor(txHash);
      if (e.recording.status === "failed" || e.recording.status === "not-configured") enqueue(e);
      return store.get(e.txHash)!;
    },

    survivors() {
      const all = store.all().sort((a, b) => b.verifiedAt.localeCompare(a.verifiedAt));
      return {
        count: all.length,
        recorded: all.filter((e) => e.recording.status === "recorded").length,
        registry: recorder.contract ?? null,
        recent: all.slice(0, 10).map((e) => ({ qorAddress: e.qorAddress, txHash: e.txHash, verifiedAt: e.verifiedAt, recording: e.recording.status })),
      };
    },

    /** For tests: wait for queued recordings. */
    idle: () => queue,
  };
}

export type Act3Service = ReturnType<typeof createAct3Service>;
