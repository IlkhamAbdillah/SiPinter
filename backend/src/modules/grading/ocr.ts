import type { ImageInput, VisionModel } from "./ai-client.js";
import { OCR_JSON_SCHEMA, ocrOutputSchema } from "./grading.schema.js";
import type { AiCallLog, GradingQuestion, OcrAnswers } from "./grading.types.js";
import { completeJson, type ModelCallOptions } from "./model-json.js";
import { OCR_SYSTEM_PROMPT, ocrPrompt } from "./prompts.js";
import { normalizeChoice } from "./scoring.js";

export type OcrPage = { pageNumber: number; answers: { number: number; text: string | null }[] };

/** Reads the answers on one page. One page per request keeps the image small and the output short. */
export async function ocrPage(
  model: VisionModel,
  image: ImageInput,
  pageNumber: number,
  pageCount: number,
  questions: GradingQuestion[],
  options: ModelCallOptions,
  log: AiCallLog[],
): Promise<OcrPage> {
  const output = await completeJson(
    model,
    `ocr:page-${pageNumber}`,
    { system: OCR_SYSTEM_PROMPT, prompt: ocrPrompt(questions, pageNumber, pageCount), images: [image] },
    { schema: ocrOutputSchema, jsonSchema: OCR_JSON_SCHEMA },
    // A page the model twice answers with nothing (typically a blank or nearly blank page) has no answers.
    { ...options, emptyResult: { answers: [] } },
    log,
  );
  return { pageNumber, answers: output.answers };
}

export type MergedOcr = {
  answers: OcrAnswers;
  /** Question numbers answered (non-blank) on more than one page; the first page wins. */
  conflicts: { number: number; pages: number[] }[];
  /** Numbers the model reported that are not on the exam (ignored). */
  unknownNumbers: number[];
};

/**
 * Combines the pages into one answer per exam question. Questions no page mentions are blank.
 * Multiple-choice answers are normalized to a single letter when they look like one.
 */
export function mergeOcrPages(pages: OcrPage[], questions: GradingQuestion[]): MergedOcr {
  const byNumber = new Map(questions.map((question) => [question.number, question]));
  const answers: OcrAnswers = new Map(questions.map((question) => [question.number, null]));
  const foundOn = new Map<number, number[]>();
  const unknown = new Set<number>();

  for (const page of [...pages].sort((a, b) => a.pageNumber - b.pageNumber)) {
    for (const { number, text } of page.answers) {
      const question = byNumber.get(number);
      if (!question) {
        unknown.add(number);
        continue;
      }
      const cleaned = cleanText(text);
      if (cleaned === null) continue;
      const value = question.type === "multiple_choice" ? (normalizeChoice(cleaned) ?? cleaned) : cleaned;
      const seen = foundOn.get(number) ?? [];
      if (seen.length === 0) answers.set(number, value);
      foundOn.set(number, [...seen, page.pageNumber]);
    }
  }

  return {
    answers,
    conflicts: [...foundOn].filter(([, onPages]) => onPages.length > 1).map(([number, onPages]) => ({ number, pages: onPages })),
    unknownNumbers: [...unknown].sort((a, b) => a - b),
  };
}

function cleanText(text: string | null): string | null {
  if (text === null) return null;
  const trimmed = text.replace(/\\n/g, "\n").trim();
  return trimmed === "" || /^(null|-|—)$/i.test(trimmed) ? null : trimmed;
}
