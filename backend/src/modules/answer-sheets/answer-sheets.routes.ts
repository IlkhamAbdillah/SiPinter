import { Router } from "express";
import type { Database } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { deleteQuietly, type FileStorage } from "../../lib/storage.js";
import { receiveUpload, type UploadLimits } from "../../lib/upload.js";
import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { FILE_URL_TTL_SECONDS, getAccessibleExam } from "../exams/exams.service.js";
import { autoQueueUploaded, type GradingDeps } from "../grading/grading.service.js";
import { deleteAnswerSheet, findSheetFile, listAnswerSheets } from "./answer-sheets.repository.js";
import {
  type CorrectAnswerInput,
  correctAnswerSchema,
  type CreateAnswerSheetInput,
  type LecturerScoreInput,
  type VerifySheetsInput,
  verifySheetsSchema,
  lecturerScoreSchema,
  createAnswerSheetSchema,
  examSheetsParamsSchema,
  sheetAnswerParamsSchema,
  sheetParamsSchema,
  type UpdateAnswerSheetInput,
  updateAnswerSheetSchema,
  uploadFieldsSchema,
} from "./answer-sheets.schema.js";
import {
  confirmSheetAnswers,
  correctSheetAnswer,
  verifySheets,
  createAnswerSheet,
  getAccessibleAnswerSheet,
  scoreSheetAnswer,
  getAnswerSheetDetail,
  setVerificationStatus,
} from "./answer-sheets.service.js";
import { buildResultsWorkbook } from "./answer-sheets.export.js";
import { uploadAnswerSheets } from "./answer-sheets.upload.js";

type FileDeps = { storage: FileStorage; limits: UploadLimits; grading: GradingDeps };

/**
 * Mounted at `/api/exams/:examId/answer-sheets`, behind `requireAuth`.
 * The list doubles as the exam's results: each sheet carries its score.
 */
export function examAnswerSheetsRoutes(db: Database, { storage, limits, grading }: FileDeps): Router {
  const router = Router({ mergeParams: true });

  router.get("/", validate({ params: examSheetsParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    await getAccessibleExam(db, examId, res.locals.user!);
    res.json({ data: await listAnswerSheets(db, examId) });
  });

  // Registers a student's sheet without a file; a later upload attaches the PDF.
  router.post("/", validate({ params: examSheetsParamsSchema, body: createAnswerSheetSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    await getAccessibleExam(db, examId, res.locals.user!);
    const { student_id } = res.locals.validated!.body as CreateAnswerSheetInput;
    res.status(201).json({ data: await createAnswerSheet(db, examId, student_id) });
  });

  // multipart/form-data: `file` = <code>_<NIM>.pdf or <code>.zip, optional `replace=true`.
  router.post("/upload", validate({ params: examSheetsParamsSchema }), async (req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    const exam = await getAccessibleExam(db, examId, res.locals.user!);
    const upload = await receiveUpload(req, Math.max(limits.maxPdfBytes, limits.maxZipBytes));
    try {
      const fields = uploadFieldsSchema.safeParse(upload.fields);
      if (!fields.success) {
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "Request validation failed",
          fields.error.issues.map((issue) => ({ location: "body", path: issue.path.join("."), message: issue.message })),
        );
      }
      const report = await uploadAnswerSheets(db, storage, exam, upload, { replace: fields.data.replace, limits });
      // New files go straight into the grading queue when grading can run.
      const grading_queued = await autoQueueUploaded(
        db,
        grading,
        examId,
        report.uploaded.map((sheet) => sheet.answer_sheet_id),
      );
      res.status(report.uploaded.length > 0 ? 201 : 200).json({ data: { ...report, grading_queued } });
    } finally {
      await upload.cleanup();
    }
  });

  // The results as an Excel workbook (points per question, per type, total, status).
  router.get("/export.xlsx", validate({ params: examSheetsParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    const exam = await getAccessibleExam(db, examId, res.locals.user!);
    const workbook = await buildResultsWorkbook(db, exam);
    const slug = exam.exam_name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ujian";
    res
      .set({
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="rekap-${slug}.xlsx"`,
        "Cache-Control": "no-store",
      })
      .send(workbook);
  });

  // Verifies the listed sheets of this exam together; all or nothing.
  router.post("/verify", validate({ params: examSheetsParamsSchema, body: verifySheetsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    const { sheet_ids } = res.locals.validated!.body as VerifySheetsInput;
    res.json({ data: await verifySheets(db, examId, sheet_ids, res.locals.user!) });
  });

  return router;
}

/** Mounted at `/api/answer-sheets`. */
export function answerSheetsRoutes(db: Database, sessionCookie: string, { storage, grading }: FileDeps): Router {
  const router = Router();
  router.use(requireAuth(db, sessionCookie));

  // The sheet with every question of its exam, the student's answers and the score.
  router.get("/:sheetId", validate({ params: sheetParamsSchema }), async (_req, res) => {
    const { sheetId } = res.locals.validated!.params as { sheetId: number };
    res.json({ data: await getAnswerSheetDetail(db, sheetId, res.locals.user!) });
  });

  // Redirects to a short-lived storage URL of the scanned PDF (open it in a new tab or an iframe).
  router.get("/:sheetId/file", validate({ params: sheetParamsSchema }), async (_req, res) => {
    const { sheetId } = res.locals.validated!.params as { sheetId: number };
    await getAccessibleAnswerSheet(db, sheetId, res.locals.user!);
    const sheet = await findSheetFile(db, sheetId);
    if (!sheet?.file_path) {
      throw new HttpError(404, "ANSWER_SHEET_FILE_NOT_FOUND", "No file has been uploaded for this answer sheet");
    }
    const url = await storage.presignGet(sheet.file_path, {
      expiresIn: FILE_URL_TTL_SECONDS,
      filename: sheet.original_filename ?? "lembar-jawaban.pdf",
      contentType: "application/pdf",
    });
    res.set("Cache-Control", "no-store").redirect(302, url);
  });

  router.patch(
    "/:sheetId",
    validate({ params: sheetParamsSchema, body: updateAnswerSheetSchema }),
    async (_req, res) => {
      const { sheetId } = res.locals.validated!.params as { sheetId: number };
      const { verification_status } = res.locals.validated!.body as UpdateAnswerSheetInput;
      res.json({ data: await setVerificationStatus(db, sheetId, verification_status, res.locals.user!) });
    },
  );

  // The lecturer's correction of one answer's OCR text. Clears that answer's score and the sheet's score.
  router.put(
    "/:sheetId/answers/:questionId",
    validate({ params: sheetAnswerParamsSchema, body: correctAnswerSchema }),
    async (_req, res) => {
      const { sheetId, questionId } = res.locals.validated!.params as { sheetId: number; questionId: number };
      const { student_answer_text } = res.locals.validated!.body as CorrectAnswerInput;
      res.json({ data: await correctSheetAnswer(db, grading, sheetId, questionId, student_answer_text, res.locals.user!) });
    },
  );

  // "Konfirmasi semua": marks every OCR text of the sheet as checked by the lecturer.
  router.post("/:sheetId/answers/confirm", validate({ params: sheetParamsSchema }), async (_req, res) => {
    const { sheetId } = res.locals.validated!.params as { sheetId: number };
    res.json({ data: await confirmSheetAnswers(db, sheetId, res.locals.user!) });
  });

  // The lecturer's score for one answer (`points`, or null for the pipeline's); recomputes the sheet's score.
  router.put(
    "/:sheetId/answers/:questionId/score",
    validate({ params: sheetAnswerParamsSchema, body: lecturerScoreSchema }),
    async (_req, res) => {
      const { sheetId, questionId } = res.locals.validated!.params as { sheetId: number; questionId: number };
      const { points, note } = res.locals.validated!.body as LecturerScoreInput;
      res.json({ data: await scoreSheetAnswer(db, sheetId, questionId, points, note ?? null, res.locals.user!) });
    },
  );

  // Also deletes the sheet's answers and score (ON DELETE CASCADE) and its stored PDF.
  router.delete("/:sheetId", validate({ params: sheetParamsSchema }), async (_req, res) => {
    const { sheetId } = res.locals.validated!.params as { sheetId: number };
    await getAccessibleAnswerSheet(db, sheetId, res.locals.user!);
    await deleteQuietly(storage, [await deleteAnswerSheet(db, sheetId)]);
    res.status(204).end();
  });

  return router;
}
