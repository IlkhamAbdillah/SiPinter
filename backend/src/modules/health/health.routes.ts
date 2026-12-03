import { Router } from "express";
import type { Database } from "../../config/database.js";
import { checkConnectivity } from "../settings/connectivity.service.js";
import type { SettingsDeps } from "../settings/settings.service.js";
import type { ProbeResult } from "../settings/settings.types.js";
import type { FileStorage } from "../../lib/storage.js";

const DB_CHECK_TIMEOUT_MS = 3_000;
/** The AI check calls the provider's models list; unauthenticated callers get a cached answer. */
const AI_CHECK_CACHE_MS = 60_000;

export function healthRoutes(db: Database, ai: { storage: FileStorage; deps: SettingsDeps }): Router {
  const router = Router();

  // Liveness: the API process is up. Does not touch the database,
  // so a database outage does not make orchestrators restart the API.
  router.get("/", (_req, res) => {
    res.json({ data: { status: "ok" } });
  });

  // Readiness: can the API reach PostgreSQL right now?
  router.get("/db", async (_req, res) => {
    try {
      await withTimeout(db.query("SELECT 1"), DB_CHECK_TIMEOUT_MS);
      res.json({ data: { status: "ok", database: "up" } });
    } catch (error) {
      console.error("[health] database check failed:", error instanceof Error ? error.message : error);
      res.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "Database is unreachable" } });
    }
  });

  // Is the active AI provider reachable? Only the status is returned, never the provider's answer.
  let cached: { at: number; result: ProbeResult } | null = null;
  router.get("/ai", async (_req, res) => {
    if (!cached || Date.now() - cached.at > AI_CHECK_CACHE_MS) {
      cached = { at: Date.now(), result: await checkConnectivity("ai_provider", { db, ...ai }) };
    }
    const { status, code, provider } = cached.result;
    if (status === "up") {
      res.json({ data: { status: "ok", ai_provider: "up", provider } });
    } else if (status === "not_configured") {
      res.status(503).json({ error: { code: "AI_PROVIDER_NOT_CONFIGURED", message: "No AI provider is active" } });
    } else {
      res.status(503).json({ error: { code: "AI_PROVIDER_UNAVAILABLE", message: `The AI provider is unavailable (${code})` } });
    }
  });

  return router;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
