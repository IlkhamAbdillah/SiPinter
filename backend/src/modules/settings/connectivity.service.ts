import type { Database } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import type { FileStorage } from "../../lib/storage.js";
import { findActiveProviderRow } from "./settings.repository.js";
import { probeStoredProvider, type SettingsDeps } from "./settings.service.js";
import type { ConnectivityTarget, ProbeResult } from "./settings.types.js";

const CHECK_TIMEOUT_MS = 5_000;

/** One step of the connectivity diagram, measured from the API server. */
export async function checkConnectivity(
  target: ConnectivityTarget,
  { db, storage, deps }: { db: Database; storage: FileStorage; deps: SettingsDeps },
): Promise<ProbeResult> {
  switch (target) {
    case "database":
      return timed(() => withTimeout(db.query("SELECT 1"), CHECK_TIMEOUT_MS), "database");
    case "storage":
      return timed(() => withTimeout(storage.check(), CHECK_TIMEOUT_MS), "storage");
    case "ai_service":
      return checkAiService(deps);
    case "ai_provider": {
      const row = await findActiveProviderRow(db);
      if (!row) return { status: "not_configured", code: "NOT_CONFIGURED", latency_ms: null };
      return probeStoredProvider(deps, row.provider, row);
    }
  }
}

async function timed(work: () => Promise<unknown>, label: string): Promise<ProbeResult> {
  const started = performance.now();
  try {
    await work();
    return { status: "up", code: "OK", latency_ms: Math.round(performance.now() - started) };
  } catch (error) {
    if (error instanceof HttpError && error.code === "STORAGE_NOT_CONFIGURED") {
      return { status: "not_configured", code: "NOT_CONFIGURED", latency_ms: null };
    }
    const timedOut = error instanceof Error && error.message === "timeout";
    // Log only the error name: messages can contain connection strings.
    console.error(`[connectivity] ${label} check failed: ${error instanceof Error ? error.name : "UnknownError"}`);
    return { status: "down", code: timedOut ? "TIMEOUT" : "UNREACHABLE", latency_ms: null };
  }
}

async function checkAiService(deps: SettingsDeps): Promise<ProbeResult> {
  if (!deps.aiServiceUrl) return { status: "not_configured", code: "NOT_CONFIGURED", latency_ms: null };
  const started = performance.now();
  try {
    const response = await deps.fetch(`${deps.aiServiceUrl.replace(/\/+$/, "")}/health`, {
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    const latency_ms = Math.round(performance.now() - started);
    return response.ok
      ? { status: "up", code: "OK", latency_ms }
      : { status: "down", code: "HTTP_ERROR", latency_ms, http_status: response.status };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { status: "down", code: timedOut ? "TIMEOUT" : "UNREACHABLE", latency_ms: null };
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
