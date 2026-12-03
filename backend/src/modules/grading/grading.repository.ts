import type { Queryable } from "../../config/database.js";
import type { GradingStatus } from "../answer-sheets/answer-sheets.types.js";
import type { QuestionType } from "../questions/questions.types.js";

/**
 * A sheet still needs grading when it has a file, is not verified, and is new or failed. A sheet
 * the lecturer corrected afterwards stays graded: the lecturer scores the corrected answers.
 */
const NEEDS_GRADING = `
  s.file_path IS NOT NULL
  AND s.verification_status = 'pending'
  AND s.grading_status IN ('not_graded', 'failed')`;

/** Graded sheets with a score are only taken when the lecturer asks to grade everything again. */
const CAN_REGRADE = `
  s.file_path IS NOT NULL
  AND s.verification_status = 'pending'
  AND s.grading_status IN ('not_graded', 'failed', 'graded')`;

export type GradingCounts = Record<GradingStatus, number> & { needs_grading: number; regradable: number };

export async function gradingCounts(db: Queryable, examId: number): Promise<GradingCounts> {
  const { rows } = await db.query<GradingCounts>(
    `SELECT count(*) FILTER (WHERE s.grading_status = 'not_graded')::int AS not_graded,
            count(*) FILTER (WHERE s.grading_status = 'queued')::int AS queued,
            count(*) FILTER (WHERE s.grading_status = 'processing')::int AS processing,
            count(*) FILTER (WHERE s.grading_status = 'graded')::int AS graded,
            count(*) FILTER (WHERE s.grading_status = 'failed')::int AS failed,
            count(*) FILTER (WHERE ${NEEDS_GRADING})::int AS needs_grading,
            count(*) FILTER (WHERE ${CAN_REGRADE})::int AS regradable
       FROM answer_sheets s
      WHERE s.exam_id = $1`,
    [examId],
  );
  return rows[0]!;
}

export type SheetGradingState = {
  answer_sheet_id: number;
  student_id: string;
  grading_status: GradingStatus;
  grading_error: string | null;
  graded_at: string | null;
  score: number | null;
};

export async function listSheetGradingStates(db: Queryable, examId: number): Promise<SheetGradingState[]> {
  const { rows } = await db.query<SheetGradingState>(
    `SELECT s.answer_sheet_id, s.student_id, s.grading_status, s.grading_error, s.graded_at, sc.score
       FROM answer_sheets s
       LEFT JOIN scores sc ON sc.answer_sheet_id = s.answer_sheet_id
      WHERE s.exam_id = $1
      ORDER BY s.student_id`,
    [examId],
  );
  return rows;
}

/** Queues up to `limit` sheets (by NIM) and returns how many were queued. */
export async function enqueueSheets(
  db: Queryable,
  examId: number,
  { limit, regrade, sheetIds }: { limit: number; regrade: boolean; sheetIds?: number[] },
): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE answer_sheets
        SET grading_status = 'queued', grading_error = NULL, grading_requested_at = now(), grading_attempts = 0,
            grading_skip_ocr = false
      WHERE answer_sheet_id IN (
        SELECT s.answer_sheet_id FROM answer_sheets s
         WHERE s.exam_id = $1 AND ${regrade ? CAN_REGRADE : NEEDS_GRADING}
           AND ($3::int[] IS NULL OR s.answer_sheet_id = ANY($3::int[]))
         ORDER BY s.student_id
         LIMIT $2
         FOR UPDATE SKIP LOCKED)`,
    [examId, limit, sheetIds ?? null],
  );
  return rowCount ?? 0;
}

/**
 * Stops grading for the exam: queued sheets leave the queue and sheets being processed are
 * released (the worker notices, aborts its model call and throws the result away). Each sheet
 * goes back to where it was before it was queued.
 */
export async function cancelQueued(db: Queryable, examId: number): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE answer_sheets s
        SET grading_status = CASE WHEN EXISTS (SELECT 1 FROM scores sc WHERE sc.answer_sheet_id = s.answer_sheet_id)
                                  THEN 'graded' ELSE 'not_graded' END,
            grading_requested_at = NULL
      WHERE s.exam_id = $1 AND s.grading_status IN ('queued', 'processing')`,
    [examId],
  );
  return rowCount ?? 0;
}

export type GradingJob = {
  answer_sheet_id: number;
  exam_id: number;
  student_id: string;
  file_path: string;
  /** Changes when the PDF is replaced; the result of an older file is thrown away. */
  file_uploaded_at: string;
  grading_attempts: number;
  /** Grade the stored answer texts again (after a lecturer correction) instead of reading the PDF. */
  grading_skip_ocr: boolean;
};

/** Takes the oldest queued sheet; concurrent workers never get the same one. */
export async function claimNextJob(db: Queryable): Promise<GradingJob | undefined> {
  const { rows } = await db.query<GradingJob>(
    `UPDATE answer_sheets
        SET grading_status = 'processing', grading_started_at = now(), grading_attempts = grading_attempts + 1
      WHERE answer_sheet_id = (
        SELECT answer_sheet_id FROM answer_sheets
         WHERE grading_status = 'queued' AND file_path IS NOT NULL
         ORDER BY grading_requested_at, answer_sheet_id
         LIMIT 1
         FOR UPDATE SKIP LOCKED)
      RETURNING answer_sheet_id, exam_id, student_id, file_path, file_uploaded_at::text, grading_attempts,
                grading_skip_ocr`,
  );
  return rows[0];
}

/**
 * Sheets left in `processing` by a stopped or crashed process: queued again, or failed after
 * too many attempts.
 */
export async function requeueStaleJobs(db: Queryable, olderThanMs: number, maxAttempts: number): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE answer_sheets
        SET grading_status = CASE WHEN grading_attempts >= $2 THEN 'failed' ELSE 'queued' END,
            grading_error = CASE WHEN grading_attempts >= $2 THEN 'GRADING_INTERRUPTED' ELSE NULL END
      WHERE grading_status = 'processing'
        AND grading_started_at < now() - make_interval(secs => $1::float8 / 1000)`,
    [olderThanMs, maxAttempts],
  );
  return rowCount ?? 0;
}

export type GradingQuestionRow = {
  question_id: number;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  points: number;
  correct_answer: string | null;
  keywords: string | null;
};

export async function listGradingQuestions(db: Queryable, examId: number): Promise<GradingQuestionRow[]> {
  const { rows } = await db.query<GradingQuestionRow>(
    `SELECT q.question_id, q.question_number, q.question_type, q.question_text, q.points::float8 AS points,
            k.correct_answer, k.keywords
       FROM questions q
       LEFT JOIN answer_keys k ON k.question_id = q.question_id
      WHERE q.exam_id = $1
      ORDER BY q.question_number`,
    [examId],
  );
  return rows;
}

export type CorrectedAnswer = { question_id: number; student_answer_text: string | null; corrected_at: string };

/** Answers whose text the lecturer corrected: graded from that text, never overwritten by OCR. */
export async function listCorrectedAnswers(db: Queryable, sheetId: number): Promise<CorrectedAnswer[]> {
  const { rows } = await db.query<CorrectedAnswer>(
    `SELECT question_id, student_answer_text, corrected_at::text
       FROM answers
      WHERE answer_sheet_id = $1 AND corrected_at IS NOT NULL`,
    [sheetId],
  );
  return rows;
}

export async function currentGradingStatus(db: Queryable, sheetId: number): Promise<GradingStatus | undefined> {
  const { rows } = await db.query<{ grading_status: GradingStatus }>(
    "SELECT grading_status FROM answer_sheets WHERE answer_sheet_id = $1",
    [sheetId],
  );
  return rows[0]?.grading_status;
}

/** Locks the sheet while the result is written, so it cannot race an upload, a correction or a verification. */
export async function lockJobSheet(
  db: Queryable,
  sheetId: number,
): Promise<
  | { grading_status: GradingStatus; verification_status: string; file_path: string | null; file_uploaded_at: string | null }
  | undefined
> {
  const { rows } = await db.query<{
    grading_status: GradingStatus;
    verification_status: string;
    file_path: string | null;
    file_uploaded_at: string | null;
  }>(
    `SELECT grading_status, verification_status, file_path, file_uploaded_at::text
       FROM answer_sheets WHERE answer_sheet_id = $1 FOR UPDATE`,
    [sheetId],
  );
  return rows[0];
}

export type AnswerWrite = {
  question_id: number;
  /** OCR text; ignored for answers the lecturer corrected. */
  text: string | null;
  score: number | null;
  similarity: number | null;
  note: string | null;
  /** OCR confidence (0–1 or null); undefined keeps the stored one. */
  confidence?: number | null;
};

/** Writes the pipeline's text and score. Never touches lecturer_score or a corrected text. */
/**
 * Stores one graded answer. With `confidence` undefined (grading stored texts again) the OCR
 * confidence and the lecturer's confirmation stay; a new OCR text resets the confirmation.
 */
export async function writeAnswer(db: Queryable, sheetId: number, answer: AnswerWrite): Promise<void> {
  const fromOcr = answer.confidence !== undefined;
  await db.query(
    `INSERT INTO answers (answer_sheet_id, question_id, student_answer_text, score, similarity, grading_note, ocr_confidence)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (answer_sheet_id, question_id) DO UPDATE
        SET student_answer_text = CASE WHEN answers.corrected_at IS NULL
                                       THEN EXCLUDED.student_answer_text
                                       ELSE answers.student_answer_text END,
            score = EXCLUDED.score,
            similarity = EXCLUDED.similarity,
            grading_note = EXCLUDED.grading_note,
            ocr_confidence = CASE WHEN $8 THEN EXCLUDED.ocr_confidence ELSE answers.ocr_confidence END,
            confirmed_at = CASE WHEN $8 AND answers.corrected_at IS NULL
                                     AND answers.student_answer_text IS DISTINCT FROM EXCLUDED.student_answer_text
                                THEN NULL ELSE answers.confirmed_at END`,
    [sheetId, answer.question_id, answer.text, answer.score, answer.similarity, answer.note, answer.confidence ?? null, fromOcr],
  );
}

export type StoredAnswer = {
  question_id: number;
  student_answer_text: string | null;
  score: number | null;
  lecturer_score: number | null;
};

/** The sheet's saved answers, for grading them again without reading the PDF. */
export async function listStoredAnswers(db: Queryable, sheetId: number): Promise<StoredAnswer[]> {
  const { rows } = await db.query<StoredAnswer>(
    `SELECT question_id, student_answer_text, score, lecturer_score
       FROM answers WHERE answer_sheet_id = $1`,
    [sheetId],
  );
  return rows;
}

/**
 * Queues one graded sheet to grade its answers that lost their score (after a text correction),
 * from the stored texts. A sheet already waiting or being graded is left alone: that run reads
 * the corrected text anyway.
 */
export async function queueAnswerRegrade(db: Queryable, sheetId: number): Promise<boolean> {
  const { rowCount } = await db.query(
    `UPDATE answer_sheets
        SET grading_status = 'queued', grading_error = NULL, grading_requested_at = now(), grading_attempts = 0,
            grading_skip_ocr = true
      WHERE answer_sheet_id = $1 AND file_path IS NOT NULL AND verification_status = 'pending'
        AND grading_status NOT IN ('queued', 'processing')`,
    [sheetId],
  );
  return rowCount === 1;
}

export async function finishJob(
  db: Queryable,
  sheetId: number,
  outcome: { status: "graded" } | { status: "failed"; error: string } | { status: "queued" } | { status: "restore" },
): Promise<void> {
  switch (outcome.status) {
    case "graded":
      await db.query(
        `UPDATE answer_sheets SET grading_status = 'graded', grading_error = NULL, graded_at = now()
          WHERE answer_sheet_id = $1`,
        [sheetId],
      );
      return;
    case "failed":
      await db.query(
        `UPDATE answer_sheets SET grading_status = 'failed', grading_error = $2
          WHERE answer_sheet_id = $1 AND grading_status = 'processing'`,
        [sheetId, outcome.error],
      );
      return;
    case "queued":
      // The file changed while it was processed: grade the new one.
      await db.query(
        `UPDATE answer_sheets SET grading_status = 'queued', grading_requested_at = now()
          WHERE answer_sheet_id = $1`,
        [sheetId],
      );
      return;
    case "restore":
      // Verified meanwhile: the lecturer's decision stands, the result is not used.
      await db.query(
        `UPDATE answer_sheets s
            SET grading_status = CASE WHEN EXISTS (SELECT 1 FROM scores sc WHERE sc.answer_sheet_id = s.answer_sheet_id)
                                      THEN 'graded' ELSE 'not_graded' END
          WHERE s.answer_sheet_id = $1`,
        [sheetId],
      );
      return;
  }
}

/** When the provider rejects every call (bad key, no credits), the rest of the queue would fail too. */
export async function failQueued(db: Queryable, error: string): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE answer_sheets SET grading_status = 'failed', grading_error = $1 WHERE grading_status = 'queued'`,
    [error],
  );
  return rowCount ?? 0;
}

export type GradingRun = {
  answer_sheet_id: number;
  provider: string | null;
  model: string | null;
  status: "graded" | "failed" | "discarded";
  error_code: string | null;
  page_count: number | null;
  model_calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  cost_usd: number | null;
  duration_ms: number;
};

export async function insertGradingRun(db: Queryable, run: GradingRun): Promise<void> {
  await db.query(
    `INSERT INTO grading_runs (answer_sheet_id, provider, model, status, error_code, page_count, model_calls,
                               prompt_tokens, completion_tokens, cost_usd, duration_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      run.answer_sheet_id,
      run.provider,
      run.model,
      run.status,
      run.error_code,
      run.page_count,
      run.model_calls,
      run.prompt_tokens,
      run.completion_tokens,
      run.cost_usd,
      run.duration_ms,
    ],
  );
}
