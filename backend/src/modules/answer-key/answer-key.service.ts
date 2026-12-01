import { type Database, withTransaction } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { listQuestions } from "../questions/questions.repository.js";
import type { Question } from "../questions/questions.types.js";
import type { AnswerKeyRow } from "./answer-key.csv.js";

/**
 * Replaces every question and answer key of the exam with the CSV rows, in one transaction.
 * Refused once any answer sheet has been graded: students' answers belong to the old questions
 * and would be deleted with them.
 */
export async function importAnswerKey(db: Database, examId: number, rows: AnswerKeyRow[]): Promise<Question[]> {
  return withTransaction(db, async (client) => {
    // Serializes imports and grading writes for this exam.
    await client.query("SELECT 1 FROM exams WHERE exam_id = $1 FOR UPDATE", [examId]);
    const { rowCount } = await client.query(
      `SELECT 1 FROM scores sc
         JOIN answer_sheets s ON s.answer_sheet_id = sc.answer_sheet_id
        WHERE s.exam_id = $1
        LIMIT 1`,
      [examId],
    );
    if (rowCount) {
      throw new HttpError(
        409,
        "EXAM_ALREADY_GRADED",
        "Answer sheets of this exam have already been graded, so its answer key can no longer be replaced",
      );
    }

    await client.query("DELETE FROM questions WHERE exam_id = $1", [examId]);
    await client.query(
      `INSERT INTO questions (exam_id, question_number, question_type, question_text, points)
       SELECT $1, n, t, q, p FROM unnest($2::int[], $3::text[], $4::text[], $5::numeric[]) AS r(n, t, q, p)`,
      [
        examId,
        rows.map((row) => row.question_number),
        rows.map((row) => row.question_type),
        rows.map((row) => row.question_text),
        rows.map((row) => row.points),
      ],
    );
    await client.query(
      `INSERT INTO answer_keys (question_id, correct_answer, keywords)
       SELECT q.question_id, k.answer, k.keywords
         FROM unnest($2::int[], $3::text[], $4::text[]) AS k(n, answer, keywords)
         JOIN questions q ON q.exam_id = $1 AND q.question_number = k.n`,
      [
        examId,
        rows.map((row) => row.question_number),
        rows.map((row) => row.correct_answer),
        rows.map((row) => row.keywords),
      ],
    );
    return listQuestions(client, examId);
  });
}
