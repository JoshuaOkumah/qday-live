import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { Act2Error, type Act2Service } from "./act2/service.js";

export interface AppDeps {
  corsOrigins?: string[];
  act2?: Act2Service;
  /** Max Act 2 attacks per visitor per minute. */
  act2PerMinute?: number;
}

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

  // No stack traces to visitors.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err instanceof Error ? err.message : err);
    res.status(500).json({ error: "internal", message: "something went wrong on our side" });
  });

  return app;
}
