import { Router } from "express";
import type { Database } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { deleteQuietly, type FileStorage } from "../../lib/storage.js";
import { receiveUpload, type UploadLimits } from "../../lib/upload.js";
import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { FILE_URL_TTL_SECONDS, getAccessibleExam } from "../exams/exams.service.js";
import { deleteAnswerSheet, findSheetFile, listAnswerSheets } from "./answer-sheets.repository.js";
import {
  type CreateAnswerSheetInput,
  createAnswerSheetSchema,
  examSheetsParamsSchema,
  sheetParamsSchema,
  type UpdateAnswerSheetInput,
  updateAnswerSheetSchema,
  uploadFieldsSchema,
} from "./answer-sheets.schema.js";
import {
  createAnswerSheet,
  getAccessibleAnswerSheet,
  getAnswerSheetDetail,
  setVerificationStatus,
} from "./answer-sheets.service.js";
import { uploadAnswerSheets } from "./answer-sheets.upload.js";

type FileDeps = { storage: FileStorage; limits: UploadLimits };

/**
 * Mounted at `/api/exams/:examId/answer-sheets`, behind `requireAuth`.
 * The list doubles as the exam's results: each sheet carries its score.
 */
export function examAnswerSheetsRoutes(db: Database, { storage, limits }: FileDeps): Router {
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
      res.status(report.uploaded.length > 0 ? 201 : 200).json({ data: report });
    } finally {
      await upload.cleanup();
    }
  });

  return router;
}

/** Mounted at `/api/answer-sheets`. */
export function answerSheetsRoutes(db: Database, sessionCookie: string, { storage }: FileDeps): Router {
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

  // Also deletes the sheet's answers and score (ON DELETE CASCADE) and its stored PDF.
  router.delete("/:sheetId", validate({ params: sheetParamsSchema }), async (_req, res) => {
    const { sheetId } = res.locals.validated!.params as { sheetId: number };
    await getAccessibleAnswerSheet(db, sheetId, res.locals.user!);
    await deleteQuietly(storage, [await deleteAnswerSheet(db, sheetId)]);
    res.status(204).end();
  });

  return router;
}
