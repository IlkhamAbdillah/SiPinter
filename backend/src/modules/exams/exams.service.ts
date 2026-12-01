import { randomUUID } from "node:crypto";
import { type Database, type Queryable, withTransaction } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { isUniqueViolation } from "../../lib/pg-errors.js";
import { deleteQuietly, type FileStorage } from "../../lib/storage.js";
import type { PublicUser } from "../users/users.types.js";
import {
  deleteExam,
  findExam,
  findExamSummary,
  insertExam,
  listUsedQuestionTypes,
  findQuestionPaper,
  setQuestionPaper,
  updateExam,
} from "./exams.repository.js";
import type { CreateExamInput, UpdateExamInput } from "./exams.schema.js";
import type { Exam, ExamSummary } from "./exams.types.js";

/** Lecturers work with their own exams only; admins can work with every exam. */
export function canAccessExam(user: PublicUser, exam: Pick<Exam, "lecturer_id">): boolean {
  return user.role === "admin" || exam.lecturer_id === user.lecturer_id;
}

/**
 * Loads an exam the user may access. Someone else's exam gets the same 404 as a missing one,
 * so ids cannot be probed to learn which exams exist.
 */
export async function getAccessibleExam(db: Queryable, examId: number, user: PublicUser): Promise<Exam> {
  const exam = await findExam(db, examId);
  if (!exam || !canAccessExam(user, exam)) throw new HttpError(404, "EXAM_NOT_FOUND", "Exam not found");
  return exam;
}

/** S3 prefix holding every file of one exam. */
export const examStoragePrefix = (examId: number) => `exams/exam-${examId}/`;

export async function createExam(db: Queryable, lecturerId: number, input: CreateExamInput): Promise<ExamSummary> {
  const examId = await withExamCodeCheck(() => insertExam(db, lecturerId, input));
  return (await findExamSummary(db, examId))!;
}

export async function editExam(db: Database, examId: number, input: UpdateExamInput): Promise<ExamSummary> {
  await withTransaction(db, async (client) => {
    if (input.question_types) {
      // Unticking a type is only allowed once no question of that type is left.
      const keep = input.question_types;
      const inUse = (await listUsedQuestionTypes(client, examId)).filter((type) => !keep.includes(type));
      if (inUse.length > 0) {
        throw new HttpError(
          409,
          "QUESTION_TYPE_IN_USE",
          "The exam still has questions of a type you want to remove",
          { question_types: inUse },
        );
      }
    }
    await withExamCodeCheck(() => updateExam(client, examId, input));
  });
  return (await findExamSummary(db, examId))!;
}

/** Deletes the exam with everything in it, then its files in storage. */
export async function removeExam(db: Queryable, storage: FileStorage, examId: number): Promise<void> {
  await deleteExam(db, examId);
  try {
    await storage.deletePrefix(examStoragePrefix(examId));
  } catch {
    console.error(`[storage] could not delete the files of exam ${examId}`);
  }
}

export async function replaceQuestionPaper(
  db: Database,
  storage: FileStorage,
  examId: number,
  file: { path: string; size: number; originalName: string },
): Promise<void> {
  const key = `${examStoragePrefix(examId)}question-paper/${randomUUID()}.pdf`;
  await storage.putFile(key, file.path, file.size, "application/pdf");
  let previous: string | null;
  try {
    previous = await withTransaction(db, async (client) => {
      const current = await findQuestionPaper(client, examId, { lock: true });
      await setQuestionPaper(client, examId, { key, filename: file.originalName });
      return current?.question_paper_path ?? null;
    });
  } catch (error) {
    await deleteQuietly(storage, [key]);
    throw error;
  }
  await deleteQuietly(storage, [previous]);
}

export async function removeQuestionPaper(db: Database, storage: FileStorage, examId: number): Promise<void> {
  const previous = await withTransaction(db, async (client) => {
    const current = await findQuestionPaper(client, examId, { lock: true });
    if (!current?.question_paper_path) throw questionPaperNotFound();
    await setQuestionPaper(client, examId, null);
    return current.question_paper_path;
  });
  await deleteQuietly(storage, [previous]);
}

export async function questionPaperUrl(db: Queryable, storage: FileStorage, examId: number): Promise<string> {
  const current = await findQuestionPaper(db, examId);
  if (!current?.question_paper_path) throw questionPaperNotFound();
  return storage.presignGet(current.question_paper_path, {
    expiresIn: FILE_URL_TTL_SECONDS,
    filename: current.question_paper_filename ?? "soal.pdf",
    contentType: "application/pdf",
  });
}

/** Lifetime of the presigned URLs used to view PDFs. */
export const FILE_URL_TTL_SECONDS = 300;

const questionPaperNotFound = () =>
  new HttpError(404, "QUESTION_PAPER_NOT_FOUND", "This exam has no question paper yet");

async function withExamCodeCheck<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isUniqueViolation(error, "unique_exam_code")) {
      throw new HttpError(409, "EXAM_CODE_TAKEN", "Another exam already uses this exam code");
    }
    throw error;
  }
}
