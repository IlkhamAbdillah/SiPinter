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
  openrouter: "https://openrouter.ai/api/v1",
};

/** Providers that cannot be called without an API key. */
export const REQUIRES_API_KEY: Record<AiProvider, boolean> = {
  anthropic: true,
  openai: true,
  gemini: true,
  self_hosted: false,
  openrouter: true,
};

/** Providers the grading pipeline can call (OpenAI-compatible chat completions with images). */
export const GRADING_PROVIDERS: readonly AiProvider[] = ["openrouter", "openai", "self_hosted"];

function modelsRequest(
  provider: AiProvider,
  baseUrl: string,
  apiKey: string | null,
): { url: string; headers: Record<string, string> } {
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
    case "openrouter":
    case "self_hosted":
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      return { url: `${baseUrl}/models`, headers };
  }
}

function modelIds(provider: AiProvider, body: unknown): string[] {
  if (provider === "gemini") {
    const models =
      (body as { models?: { name?: unknown }[] } | null)?.models ?? [];
    return models.flatMap((model) =>
      typeof model.name === "string"
        ? [model.name.replace(/^models\//, "")]
        : [],
    );
  }
  type ModelEntry = { id?: unknown; architecture?: { input_modalities?: unknown } };
  const data = (body as { data?: ModelEntry[] } | null)?.data ?? [];
  // OpenRouter lists hundreds of models; grading needs ones that read images.
  const usable =
    provider === "openrouter"
      ? data.filter(
          (model) =>
            Array.isArray(model.architecture?.input_modalities) &&
            model.architecture.input_modalities.includes("image"),
        )
      : data;
  return usable.flatMap((model) =>
    typeof model.id === "string" ? [model.id] : [],
  );
}

/**
 * Where a self-hosted server's model list may live, tried in order while the answer is 404.
 * Lecturers often enter the server root (e.g. https://ai.example.com) although the
 * OpenAI-compatible API is under /v1; Ollama also has its own /api/tags.
 */
function selfHostedCandidates(
  baseUrl: string,
): { url: string; baseUrl: string; format: "openai" | "ollama" }[] {
  const root = baseUrl.replace(/\/v1$/, "");
  const candidates: {
    url: string;
    baseUrl: string;
    format: "openai" | "ollama";
  }[] = [{ url: `${baseUrl}/models`, baseUrl, format: "openai" }];
  if (!/\/v1$/.test(baseUrl))
    candidates.push({
      url: `${baseUrl}/v1/models`,
      baseUrl: `${baseUrl}/v1`,
      format: "openai",
    });
  candidates.push({
    url: `${root}/api/tags`,
    baseUrl: `${root}/v1`,
    format: "ollama",
  });
  return candidates;
}

/**
 * Lists the provider's models with the given key: proves the endpoint is reachable and the key
 * is accepted, without spending tokens. Upstream error bodies are never passed on (they can echo
 * request details); only the HTTP status is. For a self-hosted server whose base URL misses the
 * API path, `resolved_base_url` tells the caller the base URL that worked.
 */
export async function probeProvider(
  fetchImpl: FetchLike,
  provider: AiProvider,
  settings: { baseUrl: string; apiKey: string | null; model: string | null },
): Promise<ProbeResult> {
  const { url, headers } = modelsRequest(
    provider,
    settings.baseUrl,
    settings.apiKey,
  );
  const candidates =
    provider === "self_hosted"
      ? selfHostedCandidates(settings.baseUrl)
      : [{ url, baseUrl: settings.baseUrl, format: "openai" as const }];

  const started = performance.now();
  let response: Response | undefined;
  let used = candidates[0]!;
  for (const candidate of candidates) {
    used = candidate;
    try {
      response = await fetchImpl(candidate.url, {
        headers,
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        redirect: "error",
      });
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      return {
        status: "down",
        code: timedOut ? "TIMEOUT" : "UNREACHABLE",
        latency_ms: null,
        provider,
      };
    }
    if (response.status !== 404) break;
  }
  const latency_ms = Math.round(performance.now() - started);

  if (response!.status === 401 || response!.status === 403) {
    return {
      status: "down",
      code: "AUTH_REJECTED",
      latency_ms,
      http_status: response!.status,
      provider,
    };
  }
  if (!response!.ok) {
    return {
      status: "down",
      code: "HTTP_ERROR",
      latency_ms,
      http_status: response!.status,
      provider,
    };
  }

  // OpenRouter's model list is public, so it proves nothing about the key; its key endpoint does.
  if (provider === "openrouter") {
    const keyCheck = await checkOpenRouterKey(fetchImpl, settings.baseUrl, headers);
    if (keyCheck) return { ...keyCheck, latency_ms, provider };
  }

  const body = await response!.json().catch(() => null);
  const available =
    used.format === "ollama"
      ? (
          (body as { models?: { name?: unknown }[] } | null)?.models ?? []
        ).flatMap((model) =>
          typeof model.name === "string" ? [model.name] : [],
        )
      : modelIds(provider, body);
  // Look in the whole list (OpenRouter has over 300 image models); only the answer to the browser is cut.
  const models = available.slice(0, 200);
  const modelFound =
    !settings.model || available.length === 0 || available.includes(settings.model);
  return {
    status: "up",
    code: modelFound ? "OK" : "MODEL_NOT_FOUND",
    latency_ms,
    models,
    provider,
    ...(used.baseUrl !== settings.baseUrl && {
      resolved_base_url: used.baseUrl,
    }),
  };
}

async function checkOpenRouterKey(
  fetchImpl: FetchLike,
  baseUrl: string,
  headers: Record<string, string>,
): Promise<Pick<ProbeResult, "status" | "code" | "http_status"> | null> {
  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}/key`, {
      headers,
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      redirect: "error",
    });
  } catch {
    return { status: "down", code: "UNREACHABLE" };
  }
  if (response.status === 401 || response.status === 403) {
    return { status: "down", code: "AUTH_REJECTED", http_status: response.status };
  }
  if (!response.ok) {
    return { status: "down", code: "HTTP_ERROR", http_status: response.status };
  }
  return null;
}
