import ExcelJS from "exceljs";
import type { Queryable } from "../../config/database.js";
import type { Exam } from "../exams/exams.types.js";
import { listAnswerSheets } from "./answer-sheets.repository.js";

/** Pass mark as a share of the total points; same constant as the Rekapitulasi page (frontend). */
export const PASSING_SCORE = 65;

const TYPE_LABELS: Record<string, string> = {
  multiple_choice: "Pilihan Ganda",
  short_answer: "Isian",
  essay: "Uraian",
};

type QuestionRow = { question_id: number; question_number: number; question_type: string; points: number };
type AnswerRow = { answer_sheet_id: number; question_id: number; earned: number | null };

const round2 = (value: number) => Math.round(value * 100) / 100;

function status(sheet: { score: number | null; verification_status: string }): string {
  if (sheet.score === null) return "Belum dinilai";
  if (sheet.verification_status !== "verified") return "Menunggu verifikasi";
  return sheet.score >= PASSING_SCORE ? "Lulus" : "Belum lulus";
}

/**
 * The exam's results as an .xlsx workbook: one row per answer sheet with the points of every
 * question, per question type and in total (out of the exam's total points), and the status shown
 * on the Rekapitulasi page. Cells are written as plain values, never as formulas.
 */
export async function buildResultsWorkbook(db: Queryable, exam: Exam): Promise<Buffer> {
  const [{ rows: questions }, sheets, { rows: answers }] = await Promise.all([
    db.query<QuestionRow>(
      `SELECT question_id, question_number, question_type, points::float8 AS points
         FROM questions WHERE exam_id = $1 ORDER BY question_number`,
      [exam.exam_id],
    ),
    listAnswerSheets(db, exam.exam_id),
    db.query<AnswerRow>(
      `SELECT a.answer_sheet_id, a.question_id, COALESCE(a.lecturer_score, a.score) * q.points::float8 AS earned
         FROM answers a
         JOIN questions q ON q.question_id = a.question_id
        WHERE q.exam_id = $1`,
      [exam.exam_id],
    ),
  ]);

  const earned = new Map(answers.map((row) => [`${row.answer_sheet_id}:${row.question_id}`, row.earned]));
  const totalPoints = questions.reduce((sum, question) => sum + question.points, 0);
  const types = Object.keys(TYPE_LABELS).filter((type) => questions.some((question) => question.question_type === type));
  const typePoints = (type: string) =>
    questions.filter((question) => question.question_type === type).reduce((sum, question) => sum + question.points, 0);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SiPinter";
  const sheet = workbook.addWorksheet("Rekap Nilai");
  sheet.addRow([exam.exam_name]).font = { bold: true, size: 13 };
  sheet.addRow([`Kode ujian: ${exam.exam_code ?? "-"}`, "", `Total bobot: ${round2(totalPoints)}`, "", `Batas lulus: ${PASSING_SCORE}%`]);
  sheet.addRow([]);

  const header = [
    "No",
    "NIM",
    "Nama",
    ...questions.map((question) => `Soal ${question.question_number} (${round2(question.points)})`),
    ...types.map((type) => `${TYPE_LABELS[type]} (${round2(typePoints(type))})`),
    `Total (${round2(totalPoints)})`,
    "Nilai (0-100)",
    "Status",
  ];
  const headerRow = sheet.addRow(header);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFEFEF" } };
    cell.border = { bottom: { style: "thin" } };
  });

  sheets.forEach((answerSheet, index) => {
    const graded = answerSheet.score !== null;
    // Unanswered questions of a graded sheet count as 0, like the final score.
    const points = (question: QuestionRow) => {
      if (!graded) return null;
      const value = earned.get(`${answerSheet.answer_sheet_id}:${question.question_id}`);
      return round2(value ?? 0);
    };
    sheet.addRow([
      index + 1,
      answerSheet.student_id,
      answerSheet.student_name,
      ...questions.map(points),
      ...types.map((type) => {
        const score = answerSheet.type_scores[type as keyof typeof answerSheet.type_scores];
        return score === null || score === undefined ? null : round2((score / 100) * typePoints(type));
      }),
      graded ? round2((answerSheet.score! / 100) * totalPoints) : null,
      answerSheet.score,
      status(answerSheet),
    ]);
  });

  sheet.getColumn(2).numFmt = "@";
  sheet.columns.forEach((column, index) => {
    column.width = index === 2 ? 28 : index < 2 ? 8 : 14;
  });
  sheet.views = [{ state: "frozen", ySplit: 4, xSplit: 3 }];

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
