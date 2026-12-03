import type { Queryable } from "../../config/database.js";
import type { AnswerSheetSummary, SheetAnswer, VerificationStatus } from "./answer-sheets.types.js";

const SUMMARY_COLUMNS = `
  s.answer_sheet_id, s.exam_id, s.student_id, st.name AS student_name, s.verification_status,
  (s.file_path IS NOT NULL) AS has_file, s.original_filename, s.file_uploaded_at, sc.score,
  s.grading_status, s.grading_error, s.graded_at,
  COALESCE((
    SELECT json_object_agg(t.question_type, t.score)
      FROM (
        SELECT q.question_type,
               CASE WHEN sc.score IS NULL OR count(COALESCE(a.lecturer_score, a.score)) = 0 THEN NULL
                    -- Unanswered questions of a graded sheet count as 0.
                    ELSE round((sum(COALESCE(a.lecturer_score, a.score, 0) * q.points::float8)
                                / sum(q.points::float8) * 100)::numeric, 2)::float8
               END AS score
          FROM questions q
          LEFT JOIN answers a ON a.question_id = q.question_id AND a.answer_sheet_id = s.answer_sheet_id
         WHERE q.exam_id = s.exam_id
         GROUP BY q.question_type
      ) t
  ), '{}'::json) AS type_scores`;

const SUMMARY_FROM = `
  FROM answer_sheets s
  JOIN students st ON st.student_id = s.student_id
  LEFT JOIN scores sc ON sc.answer_sheet_id = s.answer_sheet_id`;

export async function listAnswerSheets(db: Queryable, examId: number): Promise<AnswerSheetSummary[]> {
  const { rows } = await db.query<AnswerSheetSummary>(
    `SELECT ${SUMMARY_COLUMNS} ${SUMMARY_FROM} WHERE s.exam_id = $1 ORDER BY s.student_id`,
    [examId],
  );
  return rows;
}

/** Includes the exam's owner so callers can check access. */
export async function findAnswerSheet(
  db: Queryable,
  sheetId: number,
): Promise<(AnswerSheetSummary & { exam_name: string; lecturer_id: number }) | undefined> {
  const { rows } = await db.query<AnswerSheetSummary & { exam_name: string; lecturer_id: number }>(
    `SELECT ${SUMMARY_COLUMNS}, e.exam_name, e.lecturer_id
     ${SUMMARY_FROM}
     JOIN exams e ON e.exam_id = s.exam_id
     WHERE s.answer_sheet_id = $1`,
    [sheetId],
  );
  return rows[0];
}

/** Every question of the sheet's exam, with the student's answer where there is one. */
export async function listSheetAnswers(db: Queryable, sheetId: number, examId: number): Promise<SheetAnswer[]> {
  const { rows } = await db.query<SheetAnswer>(
    `SELECT q.question_id, q.question_number, q.question_type, q.question_text, q.points::float8 AS points,
            k.correct_answer, a.answer_id, a.student_answer_text, a.score, a.similarity,
            a.lecturer_score, a.lecturer_scored_at, a.original_answer_text, a.corrected_at, a.grading_note
       FROM questions q
       LEFT JOIN answer_keys k ON k.question_id = q.question_id
       LEFT JOIN answers a ON a.question_id = q.question_id AND a.answer_sheet_id = $1
      WHERE q.exam_id = $2
      ORDER BY q.question_number`,
    [sheetId, examId],
  );
  return rows;
}

/** Locks the sheet row so a correction cannot race an upload, a verification or another correction. */
export async function lockAnswerSheet(
  db: Queryable,
  sheetId: number,
): Promise<{ verification_status: VerificationStatus } | undefined> {
  const { rows } = await db.query<{ verification_status: VerificationStatus }>(
    "SELECT verification_status FROM answer_sheets WHERE answer_sheet_id = $1 FOR UPDATE",
    [sheetId],
  );
  return rows[0];
}

export async function findAnswerText(
  db: Queryable,
  sheetId: number,
  questionId: number,
): Promise<{ student_answer_text: string | null } | undefined> {
  const { rows } = await db.query<{ student_answer_text: string | null }>(
    "SELECT student_answer_text FROM answers WHERE answer_sheet_id = $1 AND question_id = $2",
    [sheetId, questionId],
  );
  return rows[0];
}

/**
 * Stores the lecturer's text for one answer (creating the row if OCR found none), keeps the
 * pipeline's text from before the first correction, and drops the scores computed from the old text.
 */
export async function correctAnswer(db: Queryable, sheetId: number, questionId: number, text: string | null) {
  await db.query(
    `INSERT INTO answers (answer_sheet_id, question_id, student_answer_text, corrected_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (answer_sheet_id, question_id) DO UPDATE
        SET original_answer_text = CASE WHEN answers.corrected_at IS NULL
                                        THEN answers.student_answer_text
                                        ELSE answers.original_answer_text END,
            student_answer_text = EXCLUDED.student_answer_text,
            score = NULL,
            similarity = NULL,
            grading_note = NULL,
            lecturer_score = NULL,
            lecturer_scored_at = NULL,
            corrected_at = now()`,
    [sheetId, questionId, text],
  );
  await db.query("DELETE FROM scores WHERE answer_sheet_id = $1", [sheetId]);
}

/** Score computed in code for a corrected answer (multiple choice, blank, exact short answer). */
export async function setCodeScore(
  db: Queryable,
  sheetId: number,
  questionId: number,
  grade: { score: number; similarity: number | null },
) {
  await db.query(
    "UPDATE answers SET score = $3, similarity = $4 WHERE answer_sheet_id = $1 AND question_id = $2",
    [sheetId, questionId, grade.score, grade.similarity],
  );
}

/** The lecturer's score for one answer (fraction of the question's points), or null to fall back to the pipeline's. */
export async function setLecturerScore(db: Queryable, sheetId: number, questionId: number, score: number | null) {
  await db.query(
    `INSERT INTO answers (answer_sheet_id, question_id, lecturer_score, lecturer_scored_at)
     VALUES ($1, $2, $3, CASE WHEN $3::float8 IS NULL THEN NULL ELSE now() END)
     ON CONFLICT (answer_sheet_id, question_id) DO UPDATE
        SET lecturer_score = EXCLUDED.lecturer_score,
            lecturer_scored_at = EXCLUDED.lecturer_scored_at`,
    [sheetId, questionId, score],
  );
}

/**
 * Recomputes the sheet's final score from its answers (the lecturer's score wins over the pipeline's).
 * Unanswered questions count as 0; while an answered question has no score at all, the sheet has none.
 */
export async function recomputeSheetScore(db: Queryable, sheetId: number, examId: number): Promise<void> {
  const { rows } = await db.query<{ complete: boolean | null; score: number | null }>(
    `SELECT bool_and(COALESCE(a.lecturer_score, a.score) IS NOT NULL OR a.student_answer_text IS NULL) AS complete,
            round((sum(COALESCE(a.lecturer_score, a.score, 0) * q.points::float8)
                   / sum(q.points::float8) * 100)::numeric, 2)::float8 AS score
       FROM questions q
       LEFT JOIN answers a ON a.question_id = q.question_id AND a.answer_sheet_id = $1
      WHERE q.exam_id = $2`,
    [sheetId, examId],
  );
  const { complete, score } = rows[0]!;
  if (complete && score !== null) {
    await db.query(
      `INSERT INTO scores (answer_sheet_id, score) VALUES ($1, $2)
       ON CONFLICT (answer_sheet_id) DO UPDATE SET score = EXCLUDED.score`,
      [sheetId, score],
    );
  } else {
    await db.query("DELETE FROM scores WHERE answer_sheet_id = $1", [sheetId]);
  }
}

export async function insertAnswerSheet(db: Queryable, examId: number, studentId: string): Promise<number> {
  const { rows } = await db.query<{ answer_sheet_id: number }>(
    "INSERT INTO answer_sheets (exam_id, student_id) VALUES ($1, $2) RETURNING answer_sheet_id",
    [examId, studentId],
  );
  return rows[0]!.answer_sheet_id;
}

/**
 * On verification the lecturer accepts the system scores of short answers and essays as their own,
 * so every such question shows a saved lecturer score. Multiple choice stays scored by the key.
 */
export async function acceptSystemScores(db: Queryable, sheetId: number): Promise<void> {
  await db.query(
    `UPDATE answers a
        SET lecturer_score = a.score, lecturer_scored_at = now()
       FROM questions q
      WHERE q.question_id = a.question_id
        AND a.answer_sheet_id = $1
        AND q.question_type <> 'multiple_choice'
        AND a.lecturer_score IS NULL
        AND a.score IS NOT NULL`,
    [sheetId],
  );
}

export async function updateVerificationStatus(
  db: Queryable,
  sheetId: number,
  status: VerificationStatus,
): Promise<void> {
  await db.query("UPDATE answer_sheets SET verification_status = $2 WHERE answer_sheet_id = $1", [sheetId, status]);
}

/** Returns the storage key of the deleted sheet's file, if it had one. */
export async function deleteAnswerSheet(db: Queryable, sheetId: number): Promise<string | null> {
  const { rows } = await db.query<{ file_path: string | null }>(
    "DELETE FROM answer_sheets WHERE answer_sheet_id = $1 RETURNING file_path",
    [sheetId],
  );
  return rows[0]?.file_path ?? null;
}

export async function findSheetFile(
  db: Queryable,
  sheetId: number,
): Promise<{ file_path: string | null; original_filename: string | null } | undefined> {
  const { rows } = await db.query<{ file_path: string | null; original_filename: string | null }>(
    "SELECT file_path, original_filename FROM answer_sheets WHERE answer_sheet_id = $1",
    [sheetId],
  );
  return rows[0];
}

export type SheetFileState = {
  answer_sheet_id: number;
  file_path: string | null;
  verification_status: VerificationStatus;
};

/** The student's sheet for the exam, locked when `lock` is set (inside a transaction only). */
export async function findSheetForStudent(
  db: Queryable,
  examId: number,
  studentId: string,
  { lock = false } = {},
): Promise<SheetFileState | undefined> {
  const { rows } = await db.query<SheetFileState>(
    `SELECT answer_sheet_id, file_path, verification_status
       FROM answer_sheets
      WHERE exam_id = $1 AND student_id = $2${lock ? " FOR UPDATE" : ""}`,
    [examId, studentId],
  );
  return rows[0];
}

export async function studentExists(db: Queryable, studentId: string): Promise<boolean> {
  const { rowCount } = await db.query("SELECT 1 FROM students WHERE student_id = $1", [studentId]);
  return rowCount === 1;
}

export async function setSheetFile(
  db: Queryable,
  sheetId: number,
  file: { key: string; filename: string; size: number },
): Promise<void> {
  await db.query(
    `UPDATE answer_sheets
        SET file_path = $2, original_filename = $3, file_size_bytes = $4, file_uploaded_at = now()
      WHERE answer_sheet_id = $1`,
    [sheetId, file.key, file.filename, file.size],
  );
}

/**
 * Grading output of the old file no longer applies to a new one. A sheet waiting in (or going
 * through) the grading queue stays there: the worker notices the new file and grades that one.
 */
export async function clearGrading(db: Queryable, sheetId: number): Promise<void> {
  await db.query("DELETE FROM scores WHERE answer_sheet_id = $1", [sheetId]);
  await db.query("DELETE FROM answers WHERE answer_sheet_id = $1", [sheetId]);
  await db.query(
    `UPDATE answer_sheets
        SET grading_status = CASE WHEN grading_status IN ('queued', 'processing') THEN grading_status ELSE 'not_graded' END,
            grading_error = NULL,
            graded_at = NULL
      WHERE answer_sheet_id = $1`,
    [sheetId],
  );
}
