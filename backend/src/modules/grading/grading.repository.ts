import type { Queryable } from "../../config/database.js";
import type { VerificationStatus } from "../answer-sheets/answer-sheets.types.js";
import type { QuestionType } from "../questions/questions.types.js";
import type { GradingErrorCode } from "./grading.errors.js";

export type GradingQuestion = {
  question_id: number;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  correct_answer: string | null;
  keywords: string | null;
  /** Set when the lecturer corrected the OCR text: that text is graded instead of reading it again. */
  corrected_text: string | null;
  /** Exact timestamp as text (a JS Date would lose microseconds), to notice corrections made meanwhile. */
  corrected_at: string | null;
};

export type GradedAnswer = {
  question_id: number;
  corrected_at: string | null;
  text: string | null;
  score: number;
  similarity: number | null;
  reasoning: string;
};

/** Queues the sheet unless it is verified, has no file, or is already queued/running. */
export async function markQueued(db: Queryable, sheetId: number): Promise<boolean> {
  const { rowCount } = await db.query(
    `UPDATE answer_sheets SET grading_status = 'queued', grading_error = NULL
      WHERE answer_sheet_id = $1 AND file_path IS NOT NULL AND verification_status = 'pending'
        AND grading_status NOT IN ('queued', 'running')`,
    [sheetId],
  );
  return rowCount === 1;
}

/** Queues every sheet of the exam that has a file and no score yet. */
export async function markExamQueued(db: Queryable, examId: number): Promise<number[]> {
  const { rows } = await db.query<{ answer_sheet_id: number }>(
    `UPDATE answer_sheets s SET grading_status = 'queued', grading_error = NULL
      WHERE s.exam_id = $1 AND s.file_path IS NOT NULL AND s.verification_status = 'pending'
        AND s.grading_status NOT IN ('queued', 'running')
        AND NOT EXISTS (SELECT 1 FROM scores sc WHERE sc.answer_sheet_id = s.answer_sheet_id)
      RETURNING s.answer_sheet_id`,
    [examId],
  );
  return rows.map((row) => row.answer_sheet_id).sort((a, b) => a - b);
}

/** queued → running. Undefined when the sheet was deleted, verified or got a new file meanwhile. */
export async function claimSheet(
  db: Queryable,
  sheetId: number,
): Promise<{ exam_id: number; file_path: string } | undefined> {
  const { rows } = await db.query<{ exam_id: number; file_path: string }>(
    `UPDATE answer_sheets SET grading_status = 'running'
      WHERE answer_sheet_id = $1 AND grading_status = 'queued'
        AND file_path IS NOT NULL AND verification_status = 'pending'
      RETURNING exam_id, file_path`,
    [sheetId],
  );
  return rows[0];
}

/** A queued sheet that can no longer be graded (e.g. verified meanwhile) must not stay "queued". */
export async function releaseQueued(db: Queryable, sheetId: number): Promise<void> {
  await db.query(
    "UPDATE answer_sheets SET grading_status = 'idle' WHERE answer_sheet_id = $1 AND grading_status = 'queued'",
    [sheetId],
  );
}

export async function listGradingQuestions(
  db: Queryable,
  examId: number,
  sheetId: number,
): Promise<GradingQuestion[]> {
  const { rows } = await db.query<GradingQuestion>(
    `SELECT q.question_id, q.question_number, q.question_type, q.question_text, k.correct_answer, k.keywords,
            CASE WHEN a.corrected_at IS NULL THEN NULL ELSE a.student_answer_text END AS corrected_text,
            a.corrected_at::text AS corrected_at
       FROM questions q
       LEFT JOIN answer_keys k ON k.question_id = q.question_id
       LEFT JOIN answers a ON a.question_id = q.question_id AND a.answer_sheet_id = $2
      WHERE q.exam_id = $1
      ORDER BY q.question_number`,
    [examId, sheetId],
  );
  return rows;
}

export async function countQuestionsWithoutKey(
  db: Queryable,
  examId: number,
): Promise<{ questions: number; without_key: number }> {
  const { rows } = await db.query<{ questions: number; without_key: number }>(
    `SELECT count(*)::int AS questions, (count(*) FILTER (WHERE k.question_id IS NULL))::int AS without_key
       FROM questions q LEFT JOIN answer_keys k ON k.question_id = q.question_id
      WHERE q.exam_id = $1`,
    [examId],
  );
  return rows[0]!;
}

export async function lockSheetForResult(
  db: Queryable,
  sheetId: number,
): Promise<{ file_path: string | null; verification_status: VerificationStatus } | undefined> {
  const { rows } = await db.query<{ file_path: string | null; verification_status: VerificationStatus }>(
    "SELECT file_path, verification_status FROM answer_sheets WHERE answer_sheet_id = $1 FOR UPDATE",
    [sheetId],
  );
  return rows[0];
}

/**
 * Stores one graded answer. An answer the lecturer corrected while the model was working is left
 * alone: the grade belongs to the old text.
 */
export async function saveGradedAnswer(db: Queryable, sheetId: number, answer: GradedAnswer): Promise<void> {
  await db.query(
    `INSERT INTO answers (answer_sheet_id, question_id, student_answer_text, score, similarity, reasoning)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (answer_sheet_id, question_id) DO UPDATE
        SET student_answer_text = EXCLUDED.student_answer_text,
            score = EXCLUDED.score,
            similarity = EXCLUDED.similarity,
            reasoning = EXCLUDED.reasoning
      WHERE answers.corrected_at::text IS NOT DISTINCT FROM $7::text`,
    [
      sheetId,
      answer.question_id,
      answer.text,
      answer.score,
      answer.similarity,
      answer.reasoning,
      answer.corrected_at,
    ],
  );
}

export async function markIdle(db: Queryable, sheetId: number): Promise<void> {
  await db.query(
    "UPDATE answer_sheets SET grading_status = 'idle', grading_error = NULL WHERE answer_sheet_id = $1",
    [sheetId],
  );
}

/** Only while this job still owns the sheet; a replaced file resets the status itself. */
export async function markFailed(
  db: Queryable,
  sheetId: number,
  filePath: string,
  code: GradingErrorCode,
): Promise<void> {
  await db.query(
    `UPDATE answer_sheets SET grading_status = 'failed', grading_error = $3
      WHERE answer_sheet_id = $1 AND file_path = $2 AND grading_status = 'running'`,
    [sheetId, filePath, code],
  );
}

/** The queue lives in memory, so jobs open at startup belong to a process that is gone. */
export async function failInterruptedJobs(db: Queryable): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE answer_sheets SET grading_status = 'failed', grading_error = 'INTERRUPTED'
      WHERE grading_status IN ('queued', 'running')`,
  );
  return rowCount ?? 0;
}
