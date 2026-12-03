import { z } from "zod";
import type { Database } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { PdfRenderError, renderPdfPages } from "../../lib/pdf-render.js";
import type { FileStorage } from "../../lib/storage.js";
import { findQuestionPaper } from "../exams/exams.repository.js";
import type { Exam } from "../exams/exams.types.js";
import { AiError, type JsonSchemaFormat } from "../grading/ai-client.js";
import { InvalidModelOutputError } from "../grading/grading.schema.js";
import type { AiCallLog } from "../grading/grading.types.js";
import type { ModelFactory } from "../grading/grading.worker.js";
import { completeJson } from "../grading/model-json.js";
import { loadActiveProvider } from "../settings/settings.service.js";
import type { SettingsDeps } from "../settings/settings.service.js";
import { type AnswerKeyCells, TYPE_LABELS } from "./answer-key.csv.js";
import type { QuestionType } from "../questions/questions.types.js";

export type ExtractDeps = {
  storage: FileStorage;
  settings: Pick<SettingsDeps, "encryptionKey">;
  createModel: ModelFactory;
  timeoutMs: number;
  maxPdfBytes: number;
  /** Longer question papers are refused. */
  maxPages: number;
};

const extractedSchema = z.object({
  questions: z
    .array(
      z.object({
        number: z.number().int().positive(),
        type: z.enum(["multiple_choice", "short_answer", "essay"]),
        text: z.string(),
        answer: z.string().nullish(),
        points: z.number().positive().nullish(),
      }),
    )
    .max(1000),
});

const EXTRACT_JSON_SCHEMA: JsonSchemaFormat = {
  name: "question_paper",
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      questions: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            number: { type: "integer" },
            type: { type: "string", enum: ["multiple_choice", "short_answer", "essay"] },
            text: { type: "string" },
            answer: { type: ["string", "null"] },
            points: { type: ["number", "null"] },
          },
          required: ["number", "type", "text", "answer", "points"],
        },
      },
    },
    required: ["questions"],
  },
};

const EXTRACT_SYSTEM_PROMPT = `You read one page of a university exam question paper and list its questions.
- number: the question number as printed.
- type: multiple_choice when the question has lettered options (A-E), short_answer for a word/number/short phrase, essay for an explanation.
- text: the full question; for multiple choice include every option on its own line ("A. ...").
- answer: the answer key only when the page states it (e.g. a key, a marked option or a model answer); otherwise null. For multiple choice use the letter only.
- points: the weight when printed next to the question, otherwise null.
- A question continued from the previous page without its number: use the number of the last question of the previous page.
- Answer with JSON only: {"questions":[...]}; an empty list when the page has no questions.`;

export type ExtractionPreview = {
  rows: (AnswerKeyCells & { nomor: string })[];
  pages_read: number;
  /** Questions whose type is not enabled for the exam; they were left out. */
  skipped_types: number[];
};

/**
 * Reads the exam's question paper with the active AI provider and returns the questions as rows
 * in the CSV columns, for the lecturer to check and complete. Nothing is saved here.
 */
export async function extractQuestionPaper(db: Database, deps: ExtractDeps, exam: Exam): Promise<ExtractionPreview> {
  const paper = await findQuestionPaper(db, exam.exam_id);
  if (!paper?.question_paper_path) {
    throw new HttpError(409, "QUESTION_PAPER_MISSING", "Upload the question paper PDF first");
  }
  const config = await loadActiveProvider(db, deps.settings);
  const model = deps.createModel(config);
  const calls: AiCallLog[] = [];

  try {
    const pdf = await deps.storage.getObject(paper.question_paper_path, deps.maxPdfBytes);
    const pages = await renderPdfPages(pdf, { maxPages: deps.maxPages });
    const byNumber = new Map<number, z.infer<typeof extractedSchema>["questions"][number]>();
    for (const page of pages) {
      const output = await completeJson(
        model,
        `extract:page-${page.pageNumber}`,
        {
          system: EXTRACT_SYSTEM_PROMPT,
          prompt: `Page ${page.pageNumber} of ${pages.length}. List the questions on this page.`,
          images: [{ mime: page.mime, data: page.data }],
        },
        { schema: extractedSchema, jsonSchema: EXTRACT_JSON_SCHEMA },
        { timeoutMs: deps.timeoutMs, emptyResult: { questions: [] } },
        calls,
      );
      for (const question of output.questions) {
        const seen = byNumber.get(question.number);
        // A question split over a page break: join its text.
        if (seen) {
          seen.text = `${seen.text}\n${question.text}`.trim();
          seen.answer ??= question.answer;
          seen.points ??= question.points;
        } else {
          byNumber.set(question.number, { ...question });
        }
      }
    }

    const enabled = new Set<QuestionType>(exam.question_types);
    const skipped: number[] = [];
    const rows = [...byNumber.values()]
      .sort((a, b) => a.number - b.number)
      .filter((question) => {
        if (enabled.has(question.type)) return true;
        skipped.push(question.number);
        return false;
      })
      .map((question) => ({
        nomor: String(question.number),
        tipe: TYPE_LABELS[question.type],
        pertanyaan: question.text.trim(),
        kunci_jawaban: (question.answer ?? "").trim(),
        bobot: question.points ? String(question.points) : "1",
        kata_kunci: "",
      }));
    return {
      rows,
      pages_read: pages.length,
      skipped_types: skipped,
    };
  } catch (error) {
    if (error instanceof AiError || error instanceof InvalidModelOutputError) {
      throw new HttpError(502, "EXTRACTION_FAILED", "The AI provider could not read the question paper", {
        reason: error.code,
      });
    }
    if (error instanceof PdfRenderError) {
      throw new HttpError(422, "INVALID_PDF", "The question paper PDF cannot be read", { reason: error.code });
    }
    throw error;
  }
}
