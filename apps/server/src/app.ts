import express, { type Express } from "express";

/** Builds the Express app. Act 2 / Act 3 routes are added in later steps. */
export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "qday-live", time: new Date().toISOString() });
  });

  return app;
}
