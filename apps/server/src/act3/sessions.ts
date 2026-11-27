import { randomBytes } from "node:crypto";

/** One visitor's Act 3 attempt. The nonce goes in the memo, so a tx can only count for the session that asked for it. */
export interface Session {
  id: string;
  nonce: string;
  createdAt: number;
  expiresAt: number;
  /** Set once a protected tx has been accepted for this session. */
  txHash?: string;
}

export const memoFor = (nonce: string) => `QDAYLIVE v1 ${nonce}`;

export interface SessionStore {
  create(): Session;
  get(id: string): Session | undefined;
  bind(id: string, txHash: string): void;
}

export function memorySessions(opts: { ttlMs?: number; max?: number; now?: () => number } = {}): SessionStore {
  const ttl = opts.ttlMs ?? 30 * 60_000;
  const max = opts.max ?? 10_000;
  const now = opts.now ?? Date.now;
  const map = new Map<string, Session>();

  function sweep() {
    const t = now();
    for (const [id, s] of map) if (s.expiresAt <= t) map.delete(id);
    // Oldest first: Map keeps insertion order.
    while (map.size >= max) map.delete(map.keys().next().value!);
  }

  return {
    create() {
      sweep();
      const t = now();
      const s: Session = {
        id: randomBytes(16).toString("hex"),
        nonce: randomBytes(8).toString("hex"),
        createdAt: t,
        expiresAt: t + ttl,
      };
      map.set(s.id, s);
      return s;
    },
    get(id) {
      const s = map.get(id);
      if (!s || s.expiresAt <= now()) return undefined;
      return s;
    },
    bind(id, txHash) {
      const s = map.get(id);
      if (s) s.txHash = txHash;
    },
  };
}
