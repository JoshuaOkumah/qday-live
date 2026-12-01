import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { Act2Error, type Act2Service } from "./act2/service.js";
import { Act3Error, type Act3Service } from "./act3/service.js";
import { V2Error, type V2Service } from "./act3/v2.js";
import type { SurvivorStatsSource } from "./act3/stats.js";
import { WalletCheckError, type WalletChecker } from "./wallet/check.js";

export interface AppDeps {
  corsOrigins?: string[];
  act2?: Act2Service;
  /** Max Act 2 attacks per visitor per minute. */
  act2PerMinute?: number;
  act3?: Act3Service;
  /** V2: relay the survivor's own ML-DSA-87 signature to SurvivorRegistryV2 (off unless configured). */
  v2?: V2Service;
  stats?: SurvivorStatsSource;
  act3PerMinute?: number;
  wallet?: WalletChecker;
  /** Max wallet checks per visitor per minute. */
  walletPerMinute?: number;
}

const ACT3_STATUS: Record<Act3Error["code"], number> = {
  "bad-request": 400,
  "session-expired": 410,
  "session-used": 409,
  "tx-not-found": 404,
  "unknown-survivor": 404,
  "network-unavailable": 502,
};

const ACT2_STATUS: Record<Act2Error["code"], number> = {
  "not-configured": 503,
  "demo-account-missing": 503,
  "pqc-key-missing": 503,
  "demo-account-unfunded": 503,
  "network-unavailable": 502,
};

export function createApp(deps: AppDeps = {}): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // Render sits behind one proxy; needed for per-visitor rate limits.
  app.use(cors({ origin: deps.corsOrigins ?? ["http://localhost:5173"] }));
  app.use(express.json({ limit: "16kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "qday-live", time: new Date().toISOString() });
  });

  const act2Limit = rateLimit({
    windowMs: 60_000,
    limit: deps.act2PerMinute ?? 3,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({ error: "rate-limited", message: "one attack at a time — try again in a minute" }),
  });

  app.post("/api/act2/attack", act2Limit, async (_req, res, next) => {
    if (!deps.act2) return res.status(503).json({ error: "not-configured", message: "Act 2 is not set up on this server" });
    try {
      res.json(await deps.act2.attack());
    } catch (e) {
      if (e instanceof Act2Error) {
        // Send the last real result along so the screen can still show recorded evidence.
        const lastKnown = (await deps.act2.latest().catch(() => undefined)) ?? null;
        return res.status(ACT2_STATUS[e.code]).json({ error: e.code, message: e.message, lastKnown });
      }
      next(e);
    }
  });

  app.get("/api/act2/latest", async (_req, res, next) => {
    try {
      const latest = deps.act2 ? await deps.act2.latest() : undefined;
      res.json({ latest: latest ?? null });
    } catch (e) {
      next(e);
    }
  });

  /* ---------- Act 3 ---------- */

  const act3Limit = rateLimit({
    windowMs: 60_000,
    limit: deps.act3PerMinute ?? 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: "rate-limited", message: "too many requests — wait a minute" }),
  });

  const act3 = (fn: (s: Act3Service, req: Request) => unknown) => async (req: Request, res: Response, next: NextFunction) => {
    if (!deps.act3) return res.status(503).json({ error: "not-configured", message: "Act 3 is not set up on this server" });
    try {
      res.json(await fn(deps.act3, req));
    } catch (e) {
      if (e instanceof Act3Error) return res.status(ACT3_STATUS[e.code]).json({ error: e.code, message: e.message });
      next(e);
    }
  };

  app.post("/api/sessions", act3Limit, act3((s) => s.createSession()));
  app.post("/api/act3/verify", act3Limit, act3((s, req) => s.verify(req.body?.sessionId, req.body?.txHash)));
  app.get("/api/act3/survivor/:txHash", act3((s, req) => s.survivor(String(req.params.txHash))));
  app.post("/api/act3/survivor/:txHash/retry", act3Limit, act3((s, req) => s.retry(String(req.params.txHash))));

  // V2 (feature flag): the contract checks the survivor's own ML-DSA-87 signature; the server only relays.
  const V2_STATUS: Record<V2Error["code"], number> = { "not-configured": 503, "session-expired": 410, "not-protected": 409, busy: 409, "bad-request": 400 };
  const v2 = (fn: (s: V2Service, req: Request) => unknown) => async (req: Request, res: Response, next: NextFunction) => {
    if (!deps.v2?.configured) return res.status(503).json({ error: "not-configured", message: "V2 is not set up on this server" });
    try {
      res.json(await fn(deps.v2, req));
    } catch (e) {
      if (e instanceof V2Error) return res.status(V2_STATUS[e.code]).json({ error: e.code, message: e.message });
      next(e);
    }
  };
  app.get("/api/act3/v2", (_req, res) => res.json({ configured: !!deps.v2?.configured, contract: deps.v2?.contract ?? null }));
  app.post("/api/act3/v2/prepare", act3Limit, v2((s, req) => s.prepare(req.body?.sessionId)));
  app.post("/api/act3/v2/record", act3Limit, v2((s, req) => s.record(req.body?.sessionId, req.body?.pqSignature)));
  // Counter from the chain (SurvivorRegistry events). Never invented: no stats source = 503.
  app.get("/api/survivors", async (_req, res) => {
    if (!deps.stats) return res.status(503).json({ error: "not-configured", message: "survivor counter is not set up on this server" });
    try {
      res.json(await deps.stats.get());
    } catch (e) {
      res.status(502).json({ error: "network-unavailable", message: `could not read the registry: ${(e as Error).message.slice(0, 200)}` });
    }
  });

  /* ---------- "Is my wallet protected?" (read-only Diana REST proxy) ---------- */

  const walletLimit = rateLimit({
    windowMs: 60_000,
    limit: deps.walletPerMinute ?? 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: "rate-limited", message: "too many checks — wait a minute" }),
  });

  app.get("/api/wallet/:address", walletLimit, async (req, res, next) => {
    if (!deps.wallet) return res.status(503).json({ error: "not-configured", message: "wallet check is not set up on this server" });
    try {
      res.json(await deps.wallet.check(String(req.params.address).trim()));
    } catch (e) {
      if (e instanceof WalletCheckError) return res.status(e.code === "bad-address" ? 400 : 502).json({ error: e.code, message: e.message });
      next(e);
    }
  });

  // No stack traces to visitors.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err instanceof Error ? err.message : err);
    res.status(500).json({ error: "internal", message: "something went wrong on our side" });
  });

  return app;
}
