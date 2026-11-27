/** Survivors the server has verified, with their recording state. A JSON file (CLAUDE.md: no databases). */
import { readFileSync, writeFileSync } from "node:fs";

export type RecordingStatus = "not-configured" | "pending" | "recording" | "recorded" | "failed";

export interface Recording {
  status: RecordingStatus;
  /** Set only after a successful receipt (or when the registry already had it). */
  evmTxHash?: string;
  windowTxHash?: string;
  alreadyRecorded?: boolean;
  error?: string;
  updatedAt: string;
}

export interface SurvivorEntry {
  txHash: string;
  qorAddress: string;
  evmAddress: string;
  height: string;
  verifiedAt: string;
  recording: Recording;
}

export interface SurvivorStore {
  get(txHash: string): SurvivorEntry | undefined;
  put(e: SurvivorEntry): void;
  all(): SurvivorEntry[];
}

export function jsonSurvivorStore(file?: string): SurvivorStore {
  const map = new Map<string, SurvivorEntry>();
  if (file) {
    try {
      for (const e of JSON.parse(readFileSync(file, "utf8")) as SurvivorEntry[]) map.set(e.txHash, e);
    } catch {
      /* no file yet */
    }
  }
  const save = () => {
    if (!file) return;
    try {
      writeFileSync(file, JSON.stringify([...map.values()], null, 2));
    } catch {
      /* best effort; Render's disk is ephemeral anyway, the chain is the record */
    }
  };
  return {
    get: (h) => map.get(h),
    put(e) {
      map.set(e.txHash, e);
      save();
    },
    all: () => [...map.values()],
  };
}
