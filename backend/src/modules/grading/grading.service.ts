import { type ProgressEntry, progressOf } from "./grading.progress.js";
import type { Database, Queryable } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { getAccessibleExam } from "../exams/exams.service.js";
import { loadActiveProvider, type SettingsDeps } from "../settings/settings.service.js";
import type { PublicUser } from "../users/users.types.js";
import type { StartGradingInput } from "./grading.http.js";
import {
  cancelQueued,
  enqueueSheets,
  gradingCounts,
  listGradingQuestions,
  listSheetGradingStates,
} from "./grading.repository.js";

export type GradingDeps = {
  settings: Pick<SettingsDeps, "encryptionKey">;
  /** Wakes the background worker after sheets are queued. */
  notify: () => void;
};

export type GradingOverview = Awaited<ReturnType<typeof gradingCounts>> & {
  provider: { provider: string; model: string } | null;
  /** Why grading cannot start right now (an error code), or null. */
  blocked_by: string | null;
  sheets: Awaited<ReturnType<typeof listSheetGradingStates>>;
  /** Recent worker progress for this exam, newest first. */
  progress: ProgressEntry[];
};

async function blocker(db: Queryable, deps: GradingDeps, examId: number) {
  let provider: GradingOverview["provider"] = null;
  try {
    const config = await loadActiveProvider(db, deps.settings);
    provider = { provider: config.provider, model: config.model };
  } catch (error) {
    if (error instanceof HttpError) return { provider, code: error.code };
    throw error;
  }
  const questions = await listGradingQuestions(db, examId);
  if (questions.length === 0 || questions.some((question) => question.correct_answer === null)) {
    return { provider, code: "EXAM_HAS_NO_ANSWER_KEY" };
  }
  return { provider, code: null };
}

export async function getGradingOverview(
  db: Queryable,
  deps: GradingDeps,
  examId: number,
  user: PublicUser,
): Promise<GradingOverview> {
  await getAccessibleExam(db, examId, user);
  const [counts, sheets, check] = await Promise.all([
    gradingCounts(db, examId),
    listSheetGradingStates(db, examId),
    blocker(db, deps, examId),
  ]);
  return { ...counts, provider: check.provider, blocked_by: check.code, sheets, progress: progressOf(examId) };
}

/** Queues sheets of the exam for grading by the active AI provider. Answers 409 when it cannot run. */
export async function startGrading(
  db: Database,
  deps: GradingDeps,
  examId: number,
  input: StartGradingInput,
  user: PublicUser,
): Promise<GradingOverview & { queued_now: number }> {
  await getAccessibleExam(db, examId, user);
  // Throws AI_PROVIDER_* with its own message.
  await loadActiveProvider(db, deps.settings);
  const check = await blocker(db, deps, examId);
  if (check.code === "EXAM_HAS_NO_ANSWER_KEY") {
    throw new HttpError(409, "EXAM_HAS_NO_ANSWER_KEY", "Every question needs an answer key before grading");
  }
  const queued = await enqueueSheets(db, examId, {
    limit: input.limit ?? 1000,
    regrade: input.regrade || input.sheet_ids !== undefined,
    sheetIds: input.sheet_ids,
  });
  if (queued === 0) {
    throw new HttpError(409, "NOTHING_TO_GRADE", "No answer sheet of this exam is waiting for grading");
  }
  deps.notify();
  return { ...(await getGradingOverview(db, deps, examId, user)), queued_now: queued };
}

export async function cancelGrading(
  db: Database,
  deps: GradingDeps,
  examId: number,
  user: PublicUser,
): Promise<GradingOverview & { cancelled: number }> {
  await getAccessibleExam(db, examId, user);
  const cancelled = await cancelQueued(db, examId);
  return { ...(await getGradingOverview(db, deps, examId, user)), cancelled };
}
