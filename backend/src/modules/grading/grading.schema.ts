import { z } from "zod";
import type { JsonSchemaFormat } from "./ai-client.js";

/**
 * Output formats asked from the model. The JSON schemas go to the provider as structured
 * output; Zod validates whatever comes back, because not every model honours the schema.
 */

const MAX_ANSWER_TEXT = 10_000;
const MAX_NOTE = 1_000;

export const ocrOutputSchema = z.object({
  answers: z
    .array(
      z.object({
        number: z.number().int().nonnegative(),
        text: z.string().max(MAX_ANSWER_TEXT).nullable(),
        // How sure the model is that `text` is exactly what the student wrote. Not every model
        // returns it; out-of-range values are clamped.
        confidence: z
          .number()
          .finite()
          .nullish()
          .transform((value) => (value === null || value === undefined ? null : Math.min(1, Math.max(0, value)))),
      }),
    )
    .max(1000),
});
export type OcrOutput = z.infer<typeof ocrOutputSchema>;

export const OCR_JSON_SCHEMA: JsonSchemaFormat = {
  name: "answer_sheet_ocr",
  schema: {
    type: "object",
    properties: {
      answers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            number: { type: "integer", description: "Question number; 0 for unnumbered text continuing the previous page" },
            text: {
              type: ["string", "null"],
              description: "The student's answer as written, or null when blank/unreadable",
            },
            confidence: {
              type: ["number", "null"],
              description: "0-1: how sure you are that text is exactly what the student wrote",
            },
          },
          required: ["number", "text", "confidence"],
          additionalProperties: false,
        },
      },
    },
    required: ["answers"],
    additionalProperties: false,
  },
};

/** Scores outside 0–1 are clamped later rather than rejected. */
export const gradeOutputSchema = z.object({
  grades: z
    .array(
      z.object({
        number: z.number().int().positive(),
        score: z.number().finite(),
        similarity: z.number().finite(),
        reason: z.string().max(MAX_NOTE),
      }),
    )
    .max(1000),
});
export type GradeOutput = z.infer<typeof gradeOutputSchema>;

export const GRADE_JSON_SCHEMA: JsonSchemaFormat = {
  name: "answer_grades",
  schema: {
    type: "object",
    properties: {
      grades: {
        type: "array",
        items: {
          type: "object",
          properties: {
            number: { type: "integer", description: "Question number" },
            score: { type: "number", description: "Fraction of the question's points earned, 0 to 1" },
            similarity: { type: "number", description: "Semantic similarity to the answer key, 0 to 1" },
            reason: { type: "string", description: "Short reason in Indonesian" },
          },
          required: ["number", "score", "similarity", "reason"],
          additionalProperties: false,
        },
      },
    },
    required: ["grades"],
    additionalProperties: false,
  },
};

export class InvalidModelOutputError extends Error {
  readonly code = "AI_INVALID_OUTPUT";
  constructor(message: string) {
    super(message);
    this.name = "InvalidModelOutputError";
  }
}

/** Parses JSON from a model answer, tolerating ```json fences and text around the object. */
export function parseModelJson<T>(text: string, schema: z.ZodType<T>): T {
  const unfenced = text.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start === -1 || end <= start) throw new InvalidModelOutputError("The model answer contains no JSON object");
  let value: unknown;
  try {
    value = JSON.parse(unfenced.slice(start, end + 1));
  } catch {
    throw new InvalidModelOutputError("The model answer is not valid JSON");
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new InvalidModelOutputError("The model answer does not match the expected format");
  return parsed.data;
}
