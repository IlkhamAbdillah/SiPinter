import { Router } from "express";
import type { Database } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import type { FileStorage } from "../../lib/storage.js";
import { fileTooLarge, receiveUpload, type UploadLimits } from "../../lib/upload.js";
import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { answerKeyRoutes } from "../answer-key/answer-key.routes.js";
import { examAnswerSheetsRoutes } from "../answer-sheets/answer-sheets.routes.js";
import { gradingRoutes } from "../grading/grading.routes.js";
import type { GradingDeps } from "../grading/grading.service.js";
import { questionsRoutes } from "../questions/questions.routes.js";
import { findExamSummary, listExams } from "./exams.repository.js";
import {
  type CreateExamInput,
  createExamSchema,
  examParamsSchema,
  type UpdateExamInput,
  updateExamSchema,
} from "./exams.schema.js";
import {
  createExam,
  editExam,
  getAccessibleExam,
  questionPaperUrl,
  removeExam,
  removeQuestionPaper,
  replaceQuestionPaper,
} from "./exams.service.js";

export type ExamsDeps = {
  db: Database;
  sessionCookie: string;
  storage: FileStorage;
  limits: UploadLimits;
  grading: GradingDeps;
};

export function examsRoutes({ db, sessionCookie, storage, limits, grading }: ExamsDeps): Router {
  const router = Router();
  router.use(requireAuth(db, sessionCookie));

  router.get("/", async (_req, res) => {
    const user = res.locals.user!;
    res.json({ data: await listExams(db, user.role === "admin" ? null : user.lecturer_id) });
  });

  // The creator owns the exam.
  router.post("/", validate({ body: createExamSchema }), async (_req, res) => {
    const input = res.locals.validated!.body as CreateExamInput;
    res.status(201).json({ data: await createExam(db, res.locals.user!.lecturer_id, input) });
  });

  router.get("/:examId", validate({ params: examParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    await getAccessibleExam(db, examId, res.locals.user!);
    res.json({ data: await findExamSummary(db, examId) });
  });

  router.patch("/:examId", validate({ params: examParamsSchema, body: updateExamSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    await getAccessibleExam(db, examId, res.locals.user!);
    res.json({ data: await editExam(db, examId, res.locals.validated!.body as UpdateExamInput) });
  });

  // Also deletes the exam's questions, answer keys, answer sheets, answers and scores (ON DELETE CASCADE),
  // then every file of the exam in storage.
  router.delete("/:examId", validate({ params: examParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    await getAccessibleExam(db, examId, res.locals.user!);
    await removeExam(db, storage, examId);
    res.status(204).end();
  });

  // Question paper PDF, shown on the exam page. Redirects to a short-lived storage URL.
  router.get("/:examId/question-paper", validate({ params: examParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    await getAccessibleExam(db, examId, res.locals.user!);
    res.set("Cache-Control", "no-store").redirect(302, await questionPaperUrl(db, storage, examId));
  });

  // multipart/form-data with one PDF in `file`; replaces any previous question paper.
  router.put("/:examId/question-paper", validate({ params: examParamsSchema }), async (req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    await getAccessibleExam(db, examId, res.locals.user!);
    const upload = await receiveUpload(req, limits.maxPdfBytes);
    try {
      if (upload.file.kind !== "pdf") {
        throw new HttpError(415, "UNSUPPORTED_FILE_TYPE", "The question paper must be a PDF file");
      }
      if (upload.file.size > limits.maxPdfBytes) throw fileTooLarge(limits.maxPdfBytes);
      await replaceQuestionPaper(db, storage, examId, upload.file);
    } finally {
      await upload.cleanup();
    }
    res.json({ data: await findExamSummary(db, examId) });
  });

  router.delete("/:examId/question-paper", validate({ params: examParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    await getAccessibleExam(db, examId, res.locals.user!);
    await removeQuestionPaper(db, storage, examId);
    res.status(204).end();
  });

  router.use("/:examId/questions", questionsRoutes(db));
  router.use(
    "/:examId/answer-key",
    answerKeyRoutes(db, limits, {
      storage,
      settings: grading.settings,
      createModel: grading.createModel,
      timeoutMs: grading.aiTimeoutMs,
      maxPdfBytes: limits.maxPdfBytes,
      maxPages: 20,
    }),
  );
  router.use("/:examId/answer-sheets", examAnswerSheetsRoutes(db, { storage, limits, grading }));
  router.use("/:examId/grading", gradingRoutes(db, grading));

  return router;
}
