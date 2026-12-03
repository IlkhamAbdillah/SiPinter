import { randomUUID } from "node:crypto";
import { type Database, withTransaction } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { isReadablePdf } from "../../lib/pdf-render.js";
import { isForeignKeyViolation, isUniqueViolation } from "../../lib/pg-errors.js";
import { deleteQuietly, type FileStorage } from "../../lib/storage.js";
import { fileTooLarge, type ReceivedUpload, sniffKind, type UploadLimits } from "../../lib/upload.js";
import { extractPdfEntries, type SkippedEntry } from "../../lib/zip.js";
import { examStoragePrefix } from "../exams/exams.service.js";
import type { Exam } from "../exams/exams.types.js";
import {
  clearGrading,
  findSheetForStudent,
  insertAnswerSheet,
  setSheetFile,
  studentExists,
} from "./answer-sheets.repository.js";
import { parseSheetFilename } from "./upload-filenames.js";

export type UploadedSheet = { answer_sheet_id: number; student_id: string; filename: string; replaced: boolean };
export type UploadReport = { uploaded: UploadedSheet[]; skipped: SkippedEntry[] };

type SheetFile = { path: string; size: number; filename: string };

/** How many files of one ZIP are sent to storage at the same time. */
const UPLOAD_CONCURRENCY = 4;

/**
 * Stores answer-sheet PDFs named `<exam code>_<NIM>.pdf`, either one PDF or a `<exam code>.zip` of them.
 * A single PDF fails the request on any problem; a ZIP is handled file by file and reports what was skipped.
 */
export async function uploadAnswerSheets(
  db: Database,
  storage: FileStorage,
  exam: Exam,
  upload: ReceivedUpload,
  { replace, limits }: { replace: boolean; limits: UploadLimits },
): Promise<UploadReport> {
  if (!exam.exam_code) {
    throw new HttpError(409, "EXAM_CODE_MISSING", "Set an exam code before uploading answer sheets");
  }
  const { file } = upload;
  if (file.kind === "other") {
    throw new HttpError(415, "UNSUPPORTED_FILE_TYPE", "Upload a PDF or a ZIP file");
  }

  const parsed = parseSheetFilename(file.originalName);
  if (!parsed || parsed.kind !== file.kind) {
    throw new HttpError(
      422,
      "INVALID_FILENAME",
      file.kind === "zip"
        ? `Name the ZIP ${exam.exam_code}.zip`
        : `Name the PDF ${exam.exam_code}_<NIM>.pdf or <NIM>.pdf, e.g. ${exam.exam_code}_01.pdf`,
    );
  }
  if (parsed.examCode !== null && parsed.examCode !== exam.exam_code) {
    throw new HttpError(422, "EXAM_CODE_MISMATCH", `This file is for exam code ${parsed.examCode}, not ${exam.exam_code}`);
  }

  if (parsed.kind === "pdf") {
    if (file.size > limits.maxPdfBytes) throw fileTooLarge(limits.maxPdfBytes);
    if (!(await isReadablePdf(file.path))) throw invalidPdf();
    const sheet = await attachSheetFile(db, storage, exam.exam_id, parsed.studentId, replace, {
      path: file.path,
      size: file.size,
      filename: file.originalName,
    });
    return { uploaded: [sheet], skipped: [] };
  }

  if (file.size > limits.maxZipBytes) throw fileTooLarge(limits.maxZipBytes);
  const { files, skipped } = await extractPdfEntries(file.path, upload.dir, {
    maxEntries: limits.maxZipEntries,
    maxEntryBytes: limits.maxPdfBytes,
    maxTotalBytes: limits.maxZipTotalBytes,
  });

  // Check names first so every problem is reported, then store the valid files.
  const accepted: (SheetFile & { studentId: string })[] = [];
  const seen = new Set<string>();
  for (const entry of files) {
    const skip = (code: string, message: string) => skipped.push({ filename: entry.filename, code, message });
    const name = parseSheetFilename(entry.filename);
    if (!name || name.kind !== "pdf") {
      skip("INVALID_FILENAME", `Name the PDF ${exam.exam_code}_<NIM>.pdf or <NIM>.pdf`);
    } else if (name.examCode !== null && name.examCode !== exam.exam_code) {
      skip("EXAM_CODE_MISMATCH", `This file is for exam code ${name.examCode}, not ${exam.exam_code}`);
    } else if (seen.has(name.studentId)) {
      skip("DUPLICATE_STUDENT", `Another file in the ZIP is already for NIM ${name.studentId}`);
    } else if ((await sniffKind(entry.path)) !== "pdf") {
      skip("NOT_A_PDF", "The file is not a valid PDF");
    } else if (!(await isReadablePdf(entry.path))) {
      skip("INVALID_PDF", "The PDF is damaged and cannot be opened");
    } else {
      seen.add(name.studentId);
      accepted.push({ ...entry, studentId: name.studentId });
    }
  }

  const uploaded: UploadedSheet[] = [];
  await forEachLimited(accepted, UPLOAD_CONCURRENCY, async (entry) => {
    try {
      uploaded.push(await attachSheetFile(db, storage, exam.exam_id, entry.studentId, replace, entry));
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      skipped.push({ filename: entry.filename, code: error.code, message: error.message });
    }
  });

  uploaded.sort((a, b) => a.student_id.localeCompare(b.student_id));
  skipped.sort((a, b) => a.filename.localeCompare(b.filename));
  return { uploaded, skipped };
}

/**
 * Stores one student's PDF and points their answer sheet at it, creating the sheet if needed.
 * A sheet that already has a file keeps it unless `replace` is set, and a verified sheet is never replaced.
 */
async function attachSheetFile(
  db: Database,
  storage: FileStorage,
  examId: number,
  studentId: string,
  replace: boolean,
  file: SheetFile,
): Promise<UploadedSheet> {
  // Cheap checks first, so a rejected file is never sent to storage.
  if (!(await studentExists(db, studentId))) throw unknownStudent(studentId);
  checkReplaceable(await findSheetForStudent(db, examId, studentId), replace);

  const key = `${examStoragePrefix(examId)}answer-sheets/${studentId}/${randomUUID()}.pdf`;
  await storage.putFile(key, file.path, file.size, "application/pdf");

  let result: { sheetId: number; previous: string | null };
  try {
    result = await withTransaction(db, async (client) => {
      // Checked again under a row lock: another upload may have finished in the meantime.
      const sheet = await findSheetForStudent(client, examId, studentId, { lock: true });
      checkReplaceable(sheet, replace);
      let sheetId: number;
      if (sheet) {
        sheetId = sheet.answer_sheet_id;
        if (sheet.file_path) await clearGrading(client, sheetId);
      } else {
        sheetId = await insertAnswerSheet(client, examId, studentId);
      }
      await setSheetFile(client, sheetId, { key, filename: file.filename, size: file.size });
      return { sheetId, previous: sheet?.file_path ?? null };
    });
  } catch (error) {
    await deleteQuietly(storage, [key]);
    if (isForeignKeyViolation(error, "fk_answer_sheets_student")) throw unknownStudent(studentId);
    if (isUniqueViolation(error, "unique_student_exam")) {
      throw new HttpError(409, "UPLOAD_CONFLICT", "Another upload for this student is in progress, try again");
    }
    throw error;
  }

  await deleteQuietly(storage, [result.previous]);
  return { answer_sheet_id: result.sheetId, student_id: studentId, filename: file.filename, replaced: !!result.previous };
}

function checkReplaceable(
  sheet: { file_path: string | null; verification_status: string } | undefined,
  replace: boolean,
): void {
  if (!sheet?.file_path) return;
  if (sheet.verification_status === "verified") {
    throw new HttpError(409, "ANSWER_SHEET_VERIFIED", "The answer sheet is already verified; set it back to pending first");
  }
  if (!replace) {
    throw new HttpError(409, "ANSWER_SHEET_HAS_FILE", "This student already has an uploaded answer sheet");
  }
}

const invalidPdf = () =>
  new HttpError(422, "INVALID_PDF", "The PDF is damaged and cannot be opened");

const unknownStudent = (studentId: string) =>
  new HttpError(422, "UNKNOWN_STUDENT", `No student with NIM ${studentId}`);

async function forEachLimited<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++]!;
      await work(item);
    }
  });
  await Promise.all(workers);
}
