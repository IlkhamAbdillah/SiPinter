import { readFile } from "node:fs/promises";
import { Router } from "express";
import type { Database } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { contentDisposition } from "../../lib/storage.js";
import { receiveUpload, type UploadLimits } from "../../lib/upload.js";
import { validate } from "../../middlewares/validate.js";
import { examParamsSchema } from "../exams/exams.schema.js";
import { getAccessibleExam } from "../exams/exams.service.js";
import type { QuestionType } from "../questions/questions.types.js";
import { z } from "zod";
import { answerKeyTemplate, CSV_COLUMNS, parseAnswerKeyCells, parseAnswerKeyCsv } from "./answer-key.csv.js";
import { type ExtractDeps, extractQuestionPaper } from "./answer-key.extract.js";
import { importAnswerKey } from "./answer-key.service.js";

/** Mounted at `/api/exams/:examId/answer-key`, behind `requireAuth`. */
const importRowsSchema = z.object({
  rows: z
    .array(z.object(Object.fromEntries(CSV_COLUMNS.map((column) => [column, z.string().max(20_000).optional()]))))
    .min(1)
    .max(1000),
});

export function answerKeyRoutes(db: Database, limits: UploadLimits, extract: ExtractDeps): Router {
  const router = Router({ mergeParams: true });

  // An empty CSV with the expected header, named after the exam code. Not JSON: the browser downloads it.
  router.get("/template", validate({ params: examParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    const exam = await getAccessibleExam(db, examId, res.locals.user!);
    const filename = `${exam.exam_code ?? `ujian-${exam.exam_id}`}_kunci.csv`;
    res
      .type("text/csv; charset=utf-8")
      .set("Content-Disposition", contentDisposition("attachment", filename))
      .set("Cache-Control", "no-store")
      .send(answerKeyTemplate());
  });

  // Replaces the exam's questions and answer keys with the uploaded CSV (all rows or none).
  router.post("/", validate({ params: examParamsSchema }), async (req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    const exam = await getAccessibleExam(db, examId, res.locals.user!);
    const upload = await receiveUpload(req, limits.maxCsvBytes);
    try {
      if (upload.file.kind === "zip") {
        // .xlsx files are ZIP archives.
        throw new HttpError(415, "UNSUPPORTED_FILE_TYPE", "Save the answer key as CSV, not as an Excel workbook");
      }
      if (upload.file.kind === "pdf") {
        throw new HttpError(415, "UNSUPPORTED_FILE_TYPE", "The answer key must be a CSV file");
      }
      const rows = parseAnswerKeyCsv(await readFile(upload.file.path), exam.question_types);
      const questions = await importAnswerKey(db, examId, rows);
      res.status(201).json({ data: { ...summarize(questions), questions } });
    } finally {
      await upload.cleanup();
    }
  });

  // Reads the question paper PDF with the active AI provider; returns rows to review, saves nothing.
  router.post("/extract", validate({ params: examParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    const exam = await getAccessibleExam(db, examId, res.locals.user!);
    res.json({ data: await extractQuestionPaper(db, extract, exam) });
  });

  // Same as the CSV import, with the rows as JSON (the reviewed extraction preview).
  router.post("/rows", validate({ params: examParamsSchema, body: importRowsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    const exam = await getAccessibleExam(db, examId, res.locals.user!);
    const { rows } = res.locals.validated!.body as z.infer<typeof importRowsSchema>;
    const questions = await importAnswerKey(db, examId, parseAnswerKeyCells(rows, exam.question_types));
    res.status(201).json({ data: { ...summarize(questions), questions } });
  });

  return router;
}

function summarize(questions: { question_type: QuestionType; points: number }[]) {
  const byType: Record<QuestionType, number> = { multiple_choice: 0, short_answer: 0, essay: 0 };
  let totalPoints = 0;
  for (const question of questions) {
    byType[question.question_type] += 1;
    totalPoints += question.points;
  }
  return {
    question_count: questions.length,
    by_type: byType,
    total_points: Math.round(totalPoints * 100) / 100,
  };
}
