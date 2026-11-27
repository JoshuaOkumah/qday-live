import { useEffect, useState } from "react";
import { getSurvivorStats, type SurvivorStats } from "../lib/api.js";

/**
 * "N wallets survived q-day": counted from SurvivorRegistry events on Diana by
 * the server. Shows nothing until a real answer arrives, and nothing on error.
 */
export function SurvivorCount({ refreshKey = 0 }: { refreshKey?: number }) {
  const [stats, setStats] = useState<SurvivorStats | null>(null);
  useEffect(() => {
    let live = true;
    void getSurvivorStats().then((s) => live && s && setStats(s));
    return () => {
      live = false;
    };
  }, [refreshKey]);
  if (!stats) return null;
  const n = stats.wallets;
  return (
    <p className="survivor-count mono">
      <span className="survivor-count__n">{n}</span> {n === 1 ? "wallet has" : "wallets have"} survived q-day on diana
      <span className="survivor-count__note muted">
        {" "}
        · counted from SurvivorRegistry {short(stats.registry)} on chain
        {stats.excludedWallets > 0 ? ", not counting our own test runs" : ""}
      </span>
    </p>
  );
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
