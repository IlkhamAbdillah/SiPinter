import type { Queryable } from "../../config/database.js";
import type { QuestionType } from "../questions/questions.types.js";
import type { CreateExamInput, UpdateExamInput } from "./exams.schema.js";
import type { Exam, ExamSummary } from "./exams.types.js";

const EXAM_COLUMNS =
  "e.exam_id, e.lecturer_id, e.exam_name, e.exam_date::text AS exam_date, e.exam_code, e.question_types";

const SUMMARY_QUERY = `
  SELECT ${EXAM_COLUMNS},
         u.name AS lecturer_name,
         CASE WHEN e.question_paper_path IS NULL THEN NULL
              ELSE json_build_object('filename', e.question_paper_filename,
                                     'uploaded_at', e.question_paper_uploaded_at)
         END AS question_paper,
         (SELECT count(*)::int FROM questions q WHERE q.exam_id = e.exam_id) AS question_count,
         (SELECT coalesce(sum(q.points), 0)::float8 FROM questions q WHERE q.exam_id = e.exam_id) AS total_points,
         (SELECT count(*)::int FROM answer_sheets s WHERE s.exam_id = e.exam_id) AS answer_sheet_count,
         (SELECT count(*)::int
            FROM answer_sheets s
            JOIN scores sc ON sc.answer_sheet_id = s.answer_sheet_id
           WHERE s.exam_id = e.exam_id) AS graded_count
    FROM exams e
    JOIN users u ON u.lecturer_id = e.lecturer_id`;

/** `lecturerId` null lists every lecturer's exams (admins). */
export async function listExams(db: Queryable, lecturerId: number | null): Promise<ExamSummary[]> {
  const { rows } = await db.query<ExamSummary>(
    `${SUMMARY_QUERY} WHERE ($1::int IS NULL OR e.lecturer_id = $1) ORDER BY e.exam_date DESC, e.exam_id DESC`,
    [lecturerId],
  );
  return rows;
}

export async function findExam(db: Queryable, examId: number): Promise<Exam | undefined> {
  const { rows } = await db.query<Exam>(`SELECT ${EXAM_COLUMNS} FROM exams e WHERE e.exam_id = $1`, [examId]);
  return rows[0];
}

export async function findExamSummary(db: Queryable, examId: number): Promise<ExamSummary | undefined> {
  const { rows } = await db.query<ExamSummary>(`${SUMMARY_QUERY} WHERE e.exam_id = $1`, [examId]);
  return rows[0];
}

export async function insertExam(db: Queryable, lecturerId: number, input: CreateExamInput): Promise<number> {
  const { rows } = await db.query<{ exam_id: number }>(
    `INSERT INTO exams (lecturer_id, exam_name, exam_date, exam_code, question_types)
     VALUES ($1, $2, $3, $4, $5) RETURNING exam_id`,
    [lecturerId, input.exam_name, input.exam_date, input.exam_code, input.question_types],
  );
  return rows[0]!.exam_id;
}

export async function updateExam(db: Queryable, examId: number, input: UpdateExamInput): Promise<void> {
  await db.query(
    `UPDATE exams
        SET exam_name = COALESCE($2, exam_name),
            exam_date = COALESCE($3::date, exam_date),
            exam_code = COALESCE($4, exam_code),
            question_types = COALESCE($5::text[], question_types)
      WHERE exam_id = $1`,
    [
      examId,
      input.exam_name ?? null,
      input.exam_date ?? null,
      input.exam_code ?? null,
      input.question_types ?? null,
    ],
  );
}

export async function deleteExam(db: Queryable, examId: number): Promise<void> {
  await db.query("DELETE FROM exams WHERE exam_id = $1", [examId]);
}

/** Question types already used by the exam's questions. */
export async function listUsedQuestionTypes(db: Queryable, examId: number): Promise<QuestionType[]> {
  const { rows } = await db.query<{ question_type: QuestionType }>(
    "SELECT DISTINCT question_type FROM questions WHERE exam_id = $1",
    [examId],
  );
  return rows.map((row) => row.question_type);
}

type QuestionPaperRow = { question_paper_path: string | null; question_paper_filename: string | null };

/** `lock` takes a row lock; only use it inside a transaction. */
export async function findQuestionPaper(
  db: Queryable,
  examId: number,
  { lock = false } = {},
): Promise<QuestionPaperRow | undefined> {
  const { rows } = await db.query<QuestionPaperRow>(
    `SELECT question_paper_path, question_paper_filename FROM exams WHERE exam_id = $1${lock ? " FOR UPDATE" : ""}`,
    [examId],
  );
  return rows[0];
}

export async function setQuestionPaper(
  db: Queryable,
  examId: number,
  file: { key: string; filename: string } | null,
): Promise<void> {
  await db.query(
    `UPDATE exams
        SET question_paper_path = $2,
            question_paper_filename = $3,
            question_paper_uploaded_at = CASE WHEN $2::text IS NULL THEN NULL ELSE now() END
      WHERE exam_id = $1`,
    [examId, file?.key ?? null, file?.filename ?? null],
  );
}
