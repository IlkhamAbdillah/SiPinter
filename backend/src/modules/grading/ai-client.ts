import { z } from "zod";
import type { FetchLike } from "../settings/ai-providers.js";
import { GradingError } from "./grading.errors.js";

/** An OpenAI-compatible chat endpoint: Ollama, vLLM, OpenRouter or OpenAI itself. */
export type AiConnection = {
  provider: "openai" | "self_hosted";
  baseUrl: string;
  model: string;
  apiKey: string | null;
};

export type AiClientOptions = {
  fetch: FetchLike;
  /** One call; a small self-hosted model can need minutes for a full page. */
  timeoutMs?: number;
  /** Replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
};

type AskOptions<T> = {
  system: string;
  prompt: string;
  /** JPEG page, sent before the text. */
  image?: Buffer;
  schemaName: string;
  schema: z.ZodType<T>;
  maxTokens: number;
};

const RATE_LIMIT_RETRIES = 3;
const MAX_WAIT_MS = 60_000;

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
});

/**
 * Asks for JSON matching `schema` and validates it. Small models sometimes loop or get cut off, which
 * breaks the JSON, so an invalid answer is retried once with different sampling.
 */
export async function askJson<T>(ai: AiConnection, options: AiClientOptions, ask: AskOptions<T>): Promise<T> {
  for (const retry of [false, true]) {
    const content = await complete(ai, options, ask, retry);
    const parsed = ask.schema.safeParse(parseJson(content));
    if (parsed.success) return parsed.data;
  }
  throw new GradingError("AI_BAD_OUTPUT");
}

async function complete<T>(
  ai: AiConnection,
  { fetch: fetchImpl, timeoutMs = 300_000, sleep = wait }: AiClientOptions,
  ask: AskOptions<T>,
  retry: boolean,
): Promise<string> {
  const body = JSON.stringify({
    model: ai.model,
    messages: [
      { role: "system", content: ask.system },
      {
        role: "user",
        content: [
          ...(ask.image
            ? [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${ask.image.toString("base64")}` } }]
            : []),
          { type: "text", text: ask.prompt },
        ],
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: ask.schemaName, strict: true, schema: jsonSchema(ask.schema) },
    },
    // OpenAI's newer models reject max_tokens and custom sampling.
    ...(ai.provider === "openai"
      ? { max_completion_tokens: ask.maxTokens }
      : {
          max_tokens: ask.maxTokens,
          temperature: retry ? 0.3 : 0,
          ...(retry && { frequency_penalty: 0.5 }),
        }),
    // Reasoning tokens would use up max_tokens and leave an empty answer.
    ...(new URL(ai.baseUrl).hostname === "openrouter.ai" && { reasoning: { enabled: false } }),
  });

  for (let attempt = 0; ; attempt++) {
    let response: Response;
    let payload: unknown;
    try {
      response = await fetchImpl(`${ai.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(ai.apiKey && { Authorization: `Bearer ${ai.apiKey}` }),
        },
        body,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "error",
      });
      payload = response.ok ? await response.json().catch(rethrowTimeout) : null;
    } catch (error) {
      throw new GradingError(isTimeout(error) ? "AI_TIMEOUT" : "AI_UNREACHABLE");
    }

    if (response.status === 429 && attempt < RATE_LIMIT_RETRIES) {
      await sleep(retryDelay(response.headers.get("retry-after"), attempt));
      continue;
    }
    if (response.status === 429) throw new GradingError("AI_RATE_LIMITED");
    if (response.status === 401 || response.status === 403) throw new GradingError("AI_AUTH_REJECTED");
    if (!response.ok) {
      // Only the status: upstream bodies can echo the request (student answers).
      console.error(`[grading] AI provider answered HTTP ${response.status}`);
      throw new GradingError("AI_HTTP_ERROR");
    }
    const completion = completionSchema.safeParse(payload);
    return completion.success ? (completion.data.choices[0]!.message.content ?? "") : "";
  }
}

function jsonSchema(schema: z.ZodType): unknown {
  const { $schema: _draft, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

/** Some servers ignore response_format and wrap the JSON in a Markdown code fence. */
function parseJson(content: string): unknown {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start === -1 || end < start) return undefined;
  try {
    return JSON.parse(content.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

function retryDelay(retryAfter: string | null, attempt: number): number {
  const seconds = Number(retryAfter);
  const ms = retryAfter && Number.isFinite(seconds) ? seconds * 1000 : 5_000 * 2 ** attempt;
  return Math.min(Math.max(ms, 1_000), MAX_WAIT_MS);
}

const isTimeout = (error: unknown) =>
  error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

/** A body that is not JSON is bad output (null); a timeout while reading it is a timeout. */
function rethrowTimeout(error: unknown): null {
  if (isTimeout(error)) throw error;
  return null;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
