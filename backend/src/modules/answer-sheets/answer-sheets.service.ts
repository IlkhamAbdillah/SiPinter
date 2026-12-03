import { type Database, type Queryable, withTransaction } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { isForeignKeyViolation, isUniqueViolation } from "../../lib/pg-errors.js";
import { canAccessExam, getAccessibleExam } from "../exams/exams.service.js";
import { type GradingDeps, requestAnswerRegrade } from "../grading/grading.service.js";
import { gradeWithoutModel } from "../grading/scoring.js";
import type { PublicUser } from "../users/users.types.js";
import {
  acceptSystemScores,
  confirmAnswers,
  correctAnswer,
  findAnswerSheet,
  findAnswerText,
  insertAnswerSheet,
  lockAnswerSheet,
  recomputeSheetScore,
  setCodeScore,
  setLecturerScore,
  listSheetAnswers,
  lockSheetsForVerify,
  updateVerificationStatus,
} from "./answer-sheets.repository.js";
import type { AnswerSheetDetail, AnswerSheetSummary, VerificationStatus } from "./answer-sheets.types.js";

/** Same 404 for a missing sheet and someone else's sheet, like exams. */
export async function getAccessibleAnswerSheet(db: Queryable, sheetId: number, user: PublicUser) {
  const sheet = await findAnswerSheet(db, sheetId);
  if (!sheet || !canAccessExam(user, sheet)) {
    throw new HttpError(404, "ANSWER_SHEET_NOT_FOUND", "Answer sheet not found");
  }
  return sheet;
}

export async function getAnswerSheetDetail(
  db: Queryable,
  sheetId: number,
  user: PublicUser,
): Promise<AnswerSheetDetail> {
  const { lecturer_id: _owner, ...sheet } = await getAccessibleAnswerSheet(db, sheetId, user);
  return { ...sheet, answers: await listSheetAnswers(db, sheetId, sheet.exam_id) };
}

export async function createAnswerSheet(db: Queryable, examId: number, studentId: string): Promise<AnswerSheetSummary> {
  let sheetId: number;
  try {
    sheetId = await insertAnswerSheet(db, examId, studentId);
  } catch (error) {
    if (isUniqueViolation(error, "unique_student_exam")) {
      throw new HttpError(409, "ANSWER_SHEET_EXISTS", "This student already has an answer sheet for this exam");
    }
    if (isForeignKeyViolation(error, "fk_answer_sheets_student")) {
      throw new HttpError(422, "UNKNOWN_STUDENT", "No student with this NIM");
    }
    throw error;
  }
  const { lecturer_id: _owner, exam_name: _name, ...sheet } = (await findAnswerSheet(db, sheetId))!;
  return sheet;
}

export async function setVerificationStatus(
  db: Database,
  sheetId: number,
  status: VerificationStatus,
  user: PublicUser,
): Promise<AnswerSheetDetail> {
  const sheet = await getAccessibleAnswerSheet(db, sheetId, user);
  // Verifying means the lecturer has reviewed a grading result, so there must be one.
  if (status === "verified" && sheet.score === null) {
    throw new HttpError(409, "ANSWER_SHEET_NOT_GRADED", "Only a graded answer sheet can be verified");
  }
  await withTransaction(db, async (client) => {
    if (status === "verified") await acceptSystemScores(client, sheetId);
    await updateVerificationStatus(client, sheetId, status);
  });
  return getAnswerSheetDetail(db, sheetId, user);
}

/**
 * The lecturer corrects one answer's OCR text. The answer's scores (pipeline and lecturer) and the
 * sheet's final score were based on the old text, so they are cleared. Multiple choice and exact
 * short answers are scored again in code at once; other answers are queued for the AI to grade the
 * new text (no new OCR) when grading can run, otherwise the lecturer scores them.
 * A verified sheet must be set back to pending first.
 */
export async function correctSheetAnswer(
  db: Database,
  grading: GradingDeps,
  sheetId: number,
  questionId: number,
  text: string,
  user: PublicUser,
): Promise<AnswerSheetDetail> {
  const sheet = await getAccessibleAnswerSheet(db, sheetId, user);
  const questions = await listSheetAnswers(db, sheetId, sheet.exam_id);
  const question = questions.find((item) => item.question_id === questionId);
  if (!question) {
    throw new HttpError(404, "QUESTION_NOT_FOUND", "Question not found");
  }
  // Multiple choice, a blank answer and an exact short answer are scored right away in code, so a
  // correction never needs the AI. Other answers wait for the lecturer's score.
  const codeGrade =
    question.correct_answer === null
      ? null
      : gradeWithoutModel(
          {
            number: question.question_number,
            type: question.question_type,
            text: question.question_text,
            correctAnswer: question.correct_answer,
            keywords: null,
            points: question.points,
          },
          text,
        );

  const changed = await withTransaction(db, async (client) => {
    const locked = await lockAnswerSheet(client, sheetId);
    if (!locked) throw new HttpError(404, "ANSWER_SHEET_NOT_FOUND", "Answer sheet not found");
    if (locked.verification_status === "verified") {
      throw new HttpError(409, "ANSWER_SHEET_VERIFIED", "The answer sheet is already verified; set it back to pending first");
    }
    const current = await findAnswerText(client, sheetId, questionId);
    // Saving the same text again must not throw away the grading.
    if ((current?.student_answer_text ?? null) === text) return false;
    await correctAnswer(client, sheetId, questionId, text);
    if (codeGrade) await setCodeScore(client, sheetId, questionId, codeGrade);
    await recomputeSheetScore(client, sheetId, sheet.exam_id);
    return true;
  });
  if (changed && !codeGrade) await requestAnswerRegrade(db, grading, sheet.exam_id, sheetId);

  return getAnswerSheetDetail(db, sheetId, user);
}

/**
 * The lecturer's score for one answer, in points (0 to the question's points); null falls back to
 * the pipeline's score. The sheet's final score is recomputed from every answer.
 */
export async function scoreSheetAnswer(
  db: Database,
  sheetId: number,
  questionId: number,
  points: number | null,
  note: string | null,
  user: PublicUser,
): Promise<AnswerSheetDetail> {
  const sheet = await getAccessibleAnswerSheet(db, sheetId, user);
  const question = (await listSheetAnswers(db, sheetId, sheet.exam_id)).find((item) => item.question_id === questionId);
  if (!question) throw new HttpError(404, "QUESTION_NOT_FOUND", "Question not found");
  if (points !== null && points > question.points) {
    throw new HttpError(422, "SCORE_ABOVE_POINTS", `The score cannot exceed the question's ${question.points} points`);
  }

  await withTransaction(db, async (client) => {
    const locked = await lockAnswerSheet(client, sheetId);
    if (!locked) throw new HttpError(404, "ANSWER_SHEET_NOT_FOUND", "Answer sheet not found");
    if (locked.verification_status === "verified") {
      throw new HttpError(409, "ANSWER_SHEET_VERIFIED", "The answer sheet is already verified; set it back to pending first");
    }
    await setLecturerScore(
      client,
      sheetId,
      questionId,
      points === null ? null : points / question.points,
      points === null ? null : note,
    );
    await recomputeSheetScore(client, sheetId, sheet.exam_id);
  });

  return getAnswerSheetDetail(db, sheetId, user);
}

/** "Konfirmasi semua": the lecturer checked the OCR texts and found them correct. Scores do not change. */
export async function confirmSheetAnswers(db: Database, sheetId: number, user: PublicUser): Promise<AnswerSheetDetail> {
  await getAccessibleAnswerSheet(db, sheetId, user);
  await withTransaction(db, async (client) => {
    const locked = await lockAnswerSheet(client, sheetId);
    if (!locked) throw new HttpError(404, "ANSWER_SHEET_NOT_FOUND", "Answer sheet not found");
    if (locked.verification_status === "verified") {
      throw new HttpError(409, "ANSWER_SHEET_VERIFIED", "The answer sheet is already verified; set it back to pending first");
    }
    await confirmAnswers(client, sheetId);
  });
  return getAnswerSheetDetail(db, sheetId, user);
}

/**
 * Verifies several graded sheets of one exam at once. All or nothing: when any listed sheet cannot
 * be verified (not in this exam, not graded, being graded), nothing changes and the problems are listed.
 */
export async function verifySheets(
  db: Database,
  examId: number,
  sheetIds: number[],
  user: PublicUser,
): Promise<{ verified: number[] }> {
  await getAccessibleExam(db, examId, user);
  const ids = [...new Set(sheetIds)];
  return withTransaction(db, async (client) => {
    const sheets = await lockSheetsForVerify(client, examId, ids);
    const found = new Map(sheets.map((sheet) => [sheet.answer_sheet_id, sheet]));
    const problems = ids.flatMap((id): { answer_sheet_id: number; student_id: string | null; reason: string }[] => {
      const sheet = found.get(id);
      if (!sheet) return [{ answer_sheet_id: id, student_id: null, reason: "ANSWER_SHEET_NOT_FOUND" }];
      if (sheet.grading_status === "queued" || sheet.grading_status === "processing") {
        return [{ answer_sheet_id: id, student_id: sheet.student_id, reason: "GRADING_IN_PROGRESS" }];
      }
      if (!sheet.has_score) return [{ answer_sheet_id: id, student_id: sheet.student_id, reason: "ANSWER_SHEET_NOT_GRADED" }];
      return [];
    });
    if (problems.length > 0) {
      throw new HttpError(
        409,
        "SHEETS_NOT_VERIFIABLE",
        `${problems.length} answer sheet(s) cannot be verified; nothing was changed`,
        problems,
      );
    }
    const pending = sheets.filter((sheet) => sheet.verification_status !== "verified");
    for (const sheet of pending) {
      await acceptSystemScores(client, sheet.answer_sheet_id);
      await updateVerificationStatus(client, sheet.answer_sheet_id, "verified");
    }
    return { verified: ids };
  });
}
