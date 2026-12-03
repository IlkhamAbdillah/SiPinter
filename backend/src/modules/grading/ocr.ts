import type { ImageInput, VisionModel } from "./ai-client.js";
import { OCR_JSON_SCHEMA, ocrOutputSchema } from "./grading.schema.js";
import type { AiCallLog, GradingQuestion, OcrAnswers } from "./grading.types.js";
import { completeJson, type ModelCallOptions } from "./model-json.js";
import { OCR_SYSTEM_PROMPT, ocrPrompt } from "./prompts.js";
import { normalizeChoice } from "./scoring.js";

export type OcrEntry = { number: number; text: string | null; confidence?: number | null };
export type OcrPage = { pageNumber: number; answers: OcrEntry[] };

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

/**
 * Question number the model uses for text at the top of a page that carries no question number:
 * the answer from the previous page goes on there.
 */
export const CONTINUATION = 0;

export type MergedOcr = {
  answers: OcrAnswers;
  /** Lowest confidence the model gave a question's text over all pages; null when it gave none. */
  confidence: Map<number, number | null>;
  /** Multiple-choice questions answered on more than one page; the first page wins. */
  conflicts: { number: number; pages: number[] }[];
  /** Numbers the model reported that are not on the exam (ignored). */
  unknownNumbers: number[];
};

/**
 * Combines the pages into one answer per exam question. Questions no page mentions are blank.
 * Multiple-choice answers are normalized to a single letter when they look like one; a written
 * answer found on several pages (it goes on over a page break) is joined in page order.
 */
export function mergeOcrPages(pages: OcrPage[], questions: GradingQuestion[]): MergedOcr {
  const byNumber = new Map(questions.map((question) => [question.number, question]));
  const known = new Set(byNumber.keys());
  const answers: OcrAnswers = new Map(questions.map((question) => [question.number, null]));
  const confidence = new Map<number, number | null>(questions.map((question) => [question.number, null]));
  const foundOn = new Map<number, number[]>();
  const unknown = new Set<number>();
  /** The written question answered last on an earlier page: where continuation text belongs. */
  let lastWritten: number | null = null;

  for (const page of [...pages].sort((a, b) => a.pageNumber - b.pageNumber)) {
    const before: number | null = lastWritten;
    const entries: OcrEntry[] = page.answers.flatMap(({ number, text, confidence: sure }) =>
      number === CONTINUATION
        ? before === null
          ? []
          : splitNumbered(text ?? "", before, known).map((part) => ({ ...part, confidence: sure }))
        : [{ number, text, confidence: sure }],
    );
    for (const { number, text, confidence: sure } of entries) {
      const question = byNumber.get(number);
      if (!question) {
        if (number !== CONTINUATION) unknown.add(number);
        continue;
      }
      const cleaned = cleanText(text);
      if (cleaned === null) continue;
      if (sure !== null && sure !== undefined) {
        const lowest = confidence.get(number);
        confidence.set(number, lowest === null || lowest === undefined ? sure : Math.min(lowest, sure));
      }
      const seen = foundOn.get(number) ?? [];
      if (question.type === "multiple_choice") {
        if (seen.length === 0) answers.set(number, normalizeChoice(cleaned) ?? cleaned);
      } else {
        const earlier = answers.get(number);
        answers.set(number, earlier ? `${earlier}\n${cleaned}` : cleaned);
        lastWritten = number;
      }
      if (!seen.includes(page.pageNumber)) foundOn.set(number, [...seen, page.pageNumber]);
    }
  }

  return {
    answers,
    confidence,
    conflicts: [...foundOn]
      .filter(([number, onPages]) => byNumber.get(number)!.type === "multiple_choice" && onPages.length > 1)
      .map(([number, onPages]) => ({ number, pages: onPages })),
    unknownNumbers: [...unknown].sort((a, b) => a - b),
  };
}

/**
 * Splits continuation text at lines that start with a later question's number ("3. ..."), which
 * small models sometimes leave inside it. What comes before belongs to question `last`.
 */
export function splitNumbered(
  text: string,
  last: number,
  known: ReadonlySet<number>,
): { number: number; text: string }[] {
  const parts = [{ number: last, text: "" }];
  for (const line of text.replace(/\\n/g, "\n").split("\n")) {
    const marker = /^\s*(\d{1,4})\s*[.)]\s*(.*)$/.exec(line);
    const number = Number(marker?.[1]);
    if (marker && known.has(number) && number > parts.at(-1)!.number) {
      parts.push({ number, text: marker[2]! });
    } else {
      const current = parts.at(-1)!;
      current.text = current.text === "" ? line : `${current.text}\n${line}`;
    }
  }
  return parts;
}

/**
 * A unit of 1–200 characters repeated 5+ times in a row, over at least 100 characters, is a model
 * stuck in a loop, not the student's writing: keep one copy.
 */
export function collapseLoops(text: string): string {
  return text.replace(/([\s\S]{1,200}?)\1{4,}/g, (run, unit: string) => (run.length >= 100 ? unit : run));
}

function cleanText(text: string | null): string | null {
  if (text === null) return null;
  const trimmed = collapseLoops(text.replace(/\\n/g, "\n")).trim();
  return trimmed === "" || /^(null|-|—)$/i.test(trimmed) ? null : trimmed;
}
