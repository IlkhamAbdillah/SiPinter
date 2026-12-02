import type { AiProvider, ProbeResult } from "./settings.types.js";

export type FetchLike = typeof fetch;

const PROBE_TIMEOUT_MS = 8_000;

/** Used when a cloud provider has no base URL of its own. Self-hosted always needs one. */
export const DEFAULT_BASE_URLS: Record<AiProvider, string | null> = {
  anthropic: "https://api.anthropic.com/v1",
  openai: "https://api.openai.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  // OpenAI-compatible server, e.g. Ollama at http://host:11434/v1 or vLLM.
  self_hosted: null,
};

/** Providers that cannot be called without an API key. */
export const REQUIRES_API_KEY: Record<AiProvider, boolean> = {
  anthropic: true,
  openai: true,
  gemini: true,
  self_hosted: false,
};

function modelsRequest(provider: AiProvider, baseUrl: string, apiKey: string | null): { url: string; headers: Record<string, string> } {
  const headers: Record<string, string> = { Accept: "application/json" };
  switch (provider) {
    case "anthropic":
      if (apiKey) headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
      return { url: `${baseUrl}/models?limit=1000`, headers };
    case "gemini":
      if (apiKey) headers["x-goog-api-key"] = apiKey;
      return { url: `${baseUrl}/models?pageSize=1000`, headers };
    case "openai":
    case "self_hosted":
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      return { url: `${baseUrl}/models`, headers };
  }
}

function modelIds(provider: AiProvider, body: unknown): string[] {
  if (provider === "gemini") {
    const models = (body as { models?: { name?: unknown }[] } | null)?.models ?? [];
    return models.flatMap((model) => (typeof model.name === "string" ? [model.name.replace(/^models\//, "")] : []));
  }
  const data = (body as { data?: { id?: unknown }[] } | null)?.data ?? [];
  return data.flatMap((model) => (typeof model.id === "string" ? [model.id] : []));
}

/**
 * Lists the provider's models with the given key: proves the endpoint is reachable and the key
 * is accepted, without spending tokens. Upstream error bodies are never passed on (they can echo
 * request details); only the HTTP status is.
 */
export async function probeProvider(
  fetchImpl: FetchLike,
  provider: AiProvider,
  settings: { baseUrl: string; apiKey: string | null; model: string | null },
): Promise<ProbeResult> {
  const { url, headers } = modelsRequest(provider, settings.baseUrl, settings.apiKey);
  const started = performance.now();
  let response: Response;
  try {
    response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS), redirect: "error" });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { status: "down", code: timedOut ? "TIMEOUT" : "UNREACHABLE", latency_ms: null, provider };
  }
  const latency_ms = Math.round(performance.now() - started);

  if (response.status === 401 || response.status === 403) {
    return { status: "down", code: "AUTH_REJECTED", latency_ms, http_status: response.status, provider };
  }
  if (!response.ok) {
    return { status: "down", code: "HTTP_ERROR", latency_ms, http_status: response.status, provider };
  }

  const models = modelIds(provider, await response.json().catch(() => null)).slice(0, 200);
  const modelFound = !settings.model || models.length === 0 || models.includes(settings.model);
  return { status: "up", code: modelFound ? "OK" : "MODEL_NOT_FOUND", latency_ms, models, provider };
}
