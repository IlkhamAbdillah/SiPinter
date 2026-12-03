import { Router } from "express";
import type { Database } from "../../config/database.js";
import { validate } from "../../middlewares/validate.js";
import { gradingParamsSchema, type StartGradingInput, startGradingSchema } from "./grading.http.js";
import { cancelGrading, type GradingDeps, getGradingOverview, startGrading } from "./grading.service.js";

/** Mounted at `/api/exams/:examId/grading`, behind `requireAuth`. */
export function gradingRoutes(db: Database, deps: GradingDeps): Router {
  const router = Router({ mergeParams: true });

  // Counts per grading status, the active provider and each sheet's state (polled while grading runs).
  router.get("/", validate({ params: gradingParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    res.json({ data: await getGradingOverview(db, deps, examId, res.locals.user!) });
  });

  // Queues sheets for the background worker. `limit` grades only the first N (by NIM) as a trial.
  router.post("/", validate({ params: gradingParamsSchema, body: startGradingSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    const input = res.locals.validated!.body as StartGradingInput;
    res.status(202).json({ data: await startGrading(db, deps, examId, input, res.locals.user!) });
  });

  // Takes the exam's still-queued sheets out of the queue; a sheet already being processed finishes.
  router.delete("/", validate({ params: gradingParamsSchema }), async (_req, res) => {
    const { examId } = res.locals.validated!.params as { examId: number };
    res.json({ data: await cancelGrading(db, deps, examId, res.locals.user!) });
  });

  return router;
}
