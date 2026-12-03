import type { z } from "zod";
import { AiError, type CompletionRequest, type CompletionResult, type JsonSchemaFormat, type VisionModel } from "./ai-client.js";
import { InvalidModelOutputError, parseModelJson } from "./grading.schema.js";
import type { AiCallLog } from "./grading.types.js";

export type ModelCallOptions = {
  /** Send the JSON schema as structured output. Off for models that reject `response_format`. */
  useJsonSchema?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  maxTokens?: number;
  /** Returned when the model answers with nothing twice (e.g. a blank page). Without it: AI_EMPTY_RESPONSE. */
  emptyResult?: unknown;
};

/**
 * Asks the model for JSON and validates it. An answer that is empty, not valid JSON or cut off
 * is asked for once more before giving up with `AI_EMPTY_RESPONSE` / `AI_INVALID_OUTPUT`.
 * Reasoning models spend part of `maxTokens` thinking, so the budget is generous.
 */
export async function completeJson<T>(
  model: VisionModel,
  step: string,
  request: Omit<CompletionRequest, "jsonSchema" | "timeoutMs" | "maxTokens">,
  format: { schema: z.ZodType<T>; jsonSchema: JsonSchemaFormat },
  options: ModelCallOptions,
  log: AiCallLog[],
): Promise<T> {
  const maxAttempts = 2;
  let lastError: InvalidModelOutputError | AiError | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let result: CompletionResult;
    try {
      result = await model.complete({
        ...request,
        ...(options.useJsonSchema !== false && { jsonSchema: format.jsonSchema }),
        timeoutMs: options.timeoutMs,
        signal: options.signal,
        maxTokens: options.maxTokens ?? 16_000,
      });
    } catch (error) {
      if (!(error instanceof AiError) || error.code !== "AI_EMPTY_RESPONSE") throw error;
      lastError = error;
      continue;
    }
    log.push({ step, durationMs: result.durationMs, usage: result.usage, model: result.model, attempts: attempt });
    try {
      if (result.finishReason === "length") throw new InvalidModelOutputError("The model answer was cut off");
      return parseModelJson(result.text, format.schema);
    } catch (error) {
      if (!(error instanceof InvalidModelOutputError)) throw error;
      lastError = error;
    }
  }
  if (lastError instanceof AiError && options.emptyResult !== undefined) return options.emptyResult as T;
  throw lastError!;
}
