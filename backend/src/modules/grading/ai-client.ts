/**
 * Client for OpenAI-compatible chat completion APIs (OpenRouter, OpenAI, Ollama/vLLM), used by
 * the grading pipeline for OCR and grading. Tests inject a fake `VisionModel` instead.
 *
 * Provider error bodies are never passed on or logged (they can echo request details, i.e.
 * student data); errors carry only a code and the HTTP status.
 */

export type FetchLike = typeof fetch;

export type ImageInput = { mime: "image/png" | "image/jpeg"; data: Buffer };

export type JsonSchemaFormat = { name: string; schema: Record<string, unknown> };

export type CompletionRequest = {
  system: string;
  prompt: string;
  images?: ImageInput[];
  /** Asks for structured output (`response_format: json_schema`). */
  jsonSchema?: JsonSchemaFormat;
  maxTokens?: number;
  timeoutMs?: number;
  /** Aborts the call when the lecturer stops grading. */
  signal?: AbortSignal;
};

export type CompletionUsage = {
  promptTokens: number;
  completionTokens: number;
  /** In US$ when the provider reports it (OpenRouter does). */
  cost: number | null;
};

export type CompletionResult = {
  text: string;
  usage: CompletionUsage;
  /** Model that answered, as reported by the provider. */
  model: string | null;
  durationMs: number;
  /** `length` means the output was cut off by `maxTokens`. */
  finishReason: string | null;
};

export interface VisionModel {
  readonly name: string;
  complete(request: CompletionRequest): Promise<CompletionResult>;
}

export type AiErrorCode =
  | "AI_UNREACHABLE"
  | "AI_TIMEOUT"
  | "AI_AUTH_REJECTED"
  | "AI_INSUFFICIENT_CREDITS"
  | "AI_RATE_LIMITED"
  | "AI_MODEL_NOT_FOUND"
  | "AI_DATA_POLICY_BLOCKED"
  | "AI_HTTP_ERROR"
  | "AI_EMPTY_RESPONSE"
  | "AI_CANCELLED";

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = "AiError";
  }

  get retryable(): boolean {
    return this.code === "AI_UNREACHABLE" || this.code === "AI_TIMEOUT" || this.code === "AI_RATE_LIMITED" ||
      (this.code === "AI_HTTP_ERROR" && (this.httpStatus ?? 0) >= 500);
  }
}

export type OpenAiCompatibleOptions = {
  baseUrl: string;
  apiKey: string | null;
  model: string;
  fetchImpl?: FetchLike;
  /** Merged into every request body, e.g. OpenRouter's `provider` preferences. */
  extraBody?: Record<string, unknown>;
  headers?: Record<string, string>;
  /** Retries after a timeout, network error, 429 or 5xx. */
  maxRetries?: number;
  defaultTimeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

const RETRY_DELAYS_MS = [2_000, 8_000, 20_000];
const MAX_RETRY_AFTER_MS = 60_000;

export function createOpenAiCompatibleModel(options: OpenAiCompatibleOptions): VisionModel {
  const {
    baseUrl,
    apiKey,
    model,
    fetchImpl = fetch,
    extraBody = {},
    headers = {},
    maxRetries = 2,
    defaultTimeoutMs = 180_000,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = options;
  const url = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;

  async function attempt(request: CompletionRequest): Promise<CompletionResult> {
    const content: unknown[] = [{ type: "text", text: request.prompt }];
    for (const image of request.images ?? []) {
      content.push({
        type: "image_url",
        image_url: { url: `data:${image.mime};base64,${image.data.toString("base64")}` },
      });
    }
    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content },
      ],
      temperature: 0,
      ...(request.maxTokens && { max_tokens: request.maxTokens }),
      ...(request.jsonSchema && {
        response_format: {
          type: "json_schema",
          json_schema: { name: request.jsonSchema.name, strict: true, schema: request.jsonSchema.schema },
        },
      }),
      ...extraBody,
    };

    const started = performance.now();
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(apiKey && { Authorization: `Bearer ${apiKey}` }),
          ...headers,
        },
        body: JSON.stringify(body),
        signal: request.signal
          ? AbortSignal.any([request.signal, AbortSignal.timeout(request.timeoutMs ?? defaultTimeoutMs)])
          : AbortSignal.timeout(request.timeoutMs ?? defaultTimeoutMs),
        redirect: "error",
      });
    } catch (error) {
      if (request.signal?.aborted) throw new AiError("AI_CANCELLED", "Grading was stopped");
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw timedOut
        ? new AiError("AI_TIMEOUT", "The AI provider did not answer in time")
        : new AiError("AI_UNREACHABLE", "The AI provider could not be reached");
    }

    if (!response.ok) throw await httpError(response);

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new AiError("AI_EMPTY_RESPONSE", "The AI provider sent a response that is not JSON", response.status);
    }
    // OpenRouter can answer 200 with an error object when the upstream provider fails.
    const upstreamError = (json as { error?: { code?: unknown } } | null)?.error;
    if (upstreamError) {
      const status = typeof upstreamError.code === "number" ? upstreamError.code : 502;
      throw errorForStatus(status, "");
    }

    const choice = (json as { choices?: { message?: { content?: unknown }; finish_reason?: unknown }[] }).choices?.[0];
    const text = messageText(choice?.message?.content);
    if (!text) throw new AiError("AI_EMPTY_RESPONSE", "The AI provider sent an empty answer", response.status);

    const usage = (json as { usage?: Record<string, unknown> }).usage ?? {};
    return {
      text,
      usage: {
        promptTokens: numberOr(usage.prompt_tokens, 0),
        completionTokens: numberOr(usage.completion_tokens, 0),
        cost: typeof usage.cost === "number" ? usage.cost : null,
      },
      model: typeof (json as { model?: unknown }).model === "string" ? (json as { model: string }).model : null,
      durationMs: Math.round(performance.now() - started),
      finishReason: typeof choice?.finish_reason === "string" ? choice.finish_reason : null,
    };
  }

  return {
    name: model,
    async complete(request) {
      for (let retry = 0; ; retry += 1) {
        if (request.signal?.aborted) throw new AiError("AI_CANCELLED", "Grading was stopped");
        try {
          return await attempt(request);
        } catch (error) {
          if (!(error instanceof AiError) || !error.retryable || retry >= maxRetries) throw error;
          const retryAfter = error instanceof RateLimitError ? error.retryAfterMs : null;
          await sleep(retryAfter ?? RETRY_DELAYS_MS[Math.min(retry, RETRY_DELAYS_MS.length - 1)]!);
        }
      }
    },
  };
}

class RateLimitError extends AiError {
  constructor(readonly retryAfterMs: number | null) {
    super("AI_RATE_LIMITED", "The AI provider is rate limiting requests", 429);
  }
}

/** Reads the body only to classify the error; its text is never kept. */
async function httpError(response: Response): Promise<AiError> {
  if (response.status === 429) {
    const seconds = Number(response.headers.get("retry-after"));
    return new RateLimitError(Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : null);
  }
  const body = await response.text().catch(() => "");
  return errorForStatus(response.status, body);
}

function errorForStatus(status: number, body: string): AiError {
  switch (status) {
    case 401:
    case 403:
      return new AiError("AI_AUTH_REJECTED", "The AI provider rejected the API key", status);
    case 402:
      return new AiError("AI_INSUFFICIENT_CREDITS", "The AI provider account has no credits left", status);
    case 404:
      // OpenRouter answers 404 when no endpoint of the model matches the account's data policy.
      return /data policy|privacy/i.test(body)
        ? new AiError("AI_DATA_POLICY_BLOCKED", "No provider of this model matches the data policy", status)
        : new AiError("AI_MODEL_NOT_FOUND", "The AI provider does not know this model", status);
    case 429:
      return new RateLimitError(null);
    default:
      return new AiError("AI_HTTP_ERROR", `The AI provider answered HTTP ${status}`, status);
  }
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof (part as { text?: unknown })?.text === "string" ? (part as { text: string }).text : ""))
      .join("")
      .trim();
  }
  return "";
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function addUsage(total: CompletionUsage, usage: CompletionUsage): CompletionUsage {
  return {
    promptTokens: total.promptTokens + usage.promptTokens,
    completionTokens: total.completionTokens + usage.completionTokens,
    cost: total.cost === null && usage.cost === null ? null : (total.cost ?? 0) + (usage.cost ?? 0),
  };
}

export const EMPTY_USAGE: CompletionUsage = { promptTokens: 0, completionTokens: 0, cost: null };
