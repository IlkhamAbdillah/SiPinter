import { type Database, withTransaction } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { PdfRenderError, renderPdfPages, type RenderOptions } from "../../lib/pdf-render.js";
import type { FileStorage } from "../../lib/storage.js";
import { recomputeSheetScore } from "../answer-sheets/answer-sheets.repository.js";
import { type ActiveProviderConfig, loadActiveProvider, type SettingsDeps } from "../settings/settings.service.js";
import { addUsage, AiError, createOpenAiCompatibleModel, EMPTY_USAGE, type VisionModel } from "./ai-client.js";
import {
  claimNextJob,
  currentGradingStatus,
  failQueued,
  finishJob,
  type GradingJob,
  insertGradingRun,
  listCorrectedAnswers,
  listGradingQuestions,
  listStoredAnswers,
  lockJobSheet,
  requeueStaleJobs,
  writeAnswer,
} from "./grading.repository.js";
import { InvalidModelOutputError } from "./grading.schema.js";
import type { AiCallLog, GradingQuestion } from "./grading.types.js";
import type { ModelCallOptions } from "./model-json.js";
import { type ProgressEntry, recordProgress } from "./grading.progress.js";
import { CONTINUATION, mergeOcrPages, ocrPage, type OcrPage } from "./ocr.js";
import { gradeAnswers } from "./scoring.js";

export type ModelFactory = (config: ActiveProviderConfig) => VisionModel;

export type GradingWorkerOptions = {
  db: Database;
  storage: FileStorage;
  settings: Pick<SettingsDeps, "encryptionKey">;
  /** Builds the client for the active provider; tests pass a fake. */
  createModel?: ModelFactory;
  concurrency?: number;
  /** How often an idle worker looks for queued sheets it was not told about. */
  pollIntervalMs?: number;
  aiTimeoutMs?: number;
  render?: RenderOptions;
  maxPdfBytes?: number;
  /** A sheet `processing` for longer than this is assumed abandoned and queued again. */
  staleAfterMs?: number;
  maxAttempts?: number;
  /** How often a running job checks whether the lecturer stopped it. */
  cancelCheckMs?: number;
  denyDataCollection?: boolean;
  log?: (message: string) => void;
};

/** Errors after which every other queued sheet would fail the same way. */
const STOP_QUEUE_CODES = new Set([
  "AI_AUTH_REJECTED",
  "AI_INSUFFICIENT_CREDITS",
  "AI_MODEL_NOT_FOUND",
  "AI_DATA_POLICY_BLOCKED",
  "AI_PROVIDER_NOT_CONFIGURED",
  "AI_PROVIDER_UNSUPPORTED",
  "AI_PROVIDER_INCOMPLETE",
  "AI_PROVIDER_KEY_UNREADABLE",
]);

class GradingFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export function defaultModelFactory(options: { timeoutMs: number; denyDataCollection: boolean }): ModelFactory {
  return (config) =>
    createOpenAiCompatibleModel({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      defaultTimeoutMs: options.timeoutMs,
      ...(config.provider === "openrouter" && {
        headers: { "X-Title": "SiPinter" },
        extraBody: {
          usage: { include: true },
          provider: {
            require_parameters: true,
            ...(options.denyDataCollection && { data_collection: "deny" }),
          },
        },
      }),
    });
}

/**
 * Grades queued answer sheets in the background, inside the API process. The queue is the
 * answer_sheets table (`grading_status = 'queued'`), so it survives restarts and needs no extra
 * service. One backend process is assumed; `FOR UPDATE SKIP LOCKED` keeps several safe anyway.
 */
export class GradingWorker {
  private readonly options: Required<Omit<GradingWorkerOptions, "createModel" | "render">> & {
    render: RenderOptions;
  };
  private readonly createModel: ModelFactory;
  private running = false;
  private loops: Promise<void>[] = [];
  private waiters = new Set<() => void>();

  constructor(options: GradingWorkerOptions) {
    this.options = {
      concurrency: 1,
      pollIntervalMs: 5_000,
      aiTimeoutMs: 180_000,
      maxPdfBytes: 25 * 1024 * 1024,
      staleAfterMs: 30 * 60_000,
      maxAttempts: 3,
      cancelCheckMs: 3_000,
      denyDataCollection: false,
      log: (message) => console.log(`[grading] ${message}`),
      render: {},
      ...options,
    };
    this.createModel =
      options.createModel ??
      defaultModelFactory({ timeoutMs: this.options.aiTimeoutMs, denyDataCollection: this.options.denyDataCollection });
  }

  /** Starts the loops. Never throws: while the database is unavailable it keeps retrying. */
  start(): void {
    if (this.running) return;
    this.running = true;
    const recovered = this.recover();
    this.loops = Array.from({ length: this.options.concurrency }, () => recovered.then(() => this.loop()));
  }

  /** Single backend process: whatever is still `processing` belonged to a process that is gone. */
  private async recover(): Promise<void> {
    while (this.running) {
      try {
        const requeued = await requeueStaleJobs(this.options.db, 0, this.options.maxAttempts);
        if (requeued > 0) this.options.log(`${requeued} interrupted sheet(s) queued again`);
        return;
      } catch (error) {
        this.options.log(`waiting for the database: ${error instanceof Error ? error.message : String(error)}`);
        await this.idle();
      }
    }
  }

  async stop(): Promise<void> {
    this.running = false;
    this.notify();
    await Promise.all(this.loops);
  }

  /** Wakes idle loops right away (called after sheets are queued). */
  notify(): void {
    for (const wake of this.waiters) wake();
    this.waiters.clear();
  }

  /** Processes one queued sheet if there is one. Returns whether it did. */
  async runOnce(): Promise<boolean> {
    const job = await claimNextJob(this.options.db);
    if (!job) return false;
    await this.process(job);
    return true;
  }

  private async loop(): Promise<void> {
    let lastStaleCheck = Date.now();
    while (this.running) {
      let processed = false;
      try {
        if (Date.now() - lastStaleCheck > this.options.staleAfterMs) {
          lastStaleCheck = Date.now();
          await requeueStaleJobs(this.options.db, this.options.staleAfterMs, this.options.maxAttempts);
        }
        processed = await this.runOnce();
      } catch (error) {
        // Database trouble: wait for the next poll instead of spinning.
        this.options.log(`worker error: ${error instanceof Error ? error.message : String(error)}`);
      }
      if (!processed && this.running) await this.idle();
    }
  }

  private idle(): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.waiters.delete(done);
        resolve();
      };
      const timer = setTimeout(done, this.options.pollIntervalMs);
      this.waiters.add(done);
    });
  }

  private async process(job: GradingJob): Promise<void> {
    const { db, storage } = this.options;
    const sheetId = job.answer_sheet_id;
    const started = performance.now();
    const calls: AiCallLog[] = [];
    let config: ActiveProviderConfig | null = null;
    let pageCount: number | null = null;
    let status: "graded" | "failed" | "discarded" = "failed";
    let errorCode: string | null = null;
    const log = (message: string) => this.options.log(`sheet ${sheetId}: ${message}`);
    const progress = (message: string, tone: ProgressEntry["tone"] = "info", code?: string) =>
      recordProgress(job.exam_id, { student_id: job.student_id, message, tone, ...(code && { code }) });
    const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} dtk`;
    progress("Mulai dinilai, menyiapkan halaman PDF…");

    // The lecturer can stop grading at any time: the sheet leaves `processing`, the model call is aborted.
    const stop = new AbortController();
    const watcher = setInterval(() => {
      currentGradingStatus(db, sheetId)
        .then((current) => {
          if (current !== "processing") stop.abort();
        })
        .catch(() => {});
    }, this.options.cancelCheckMs);
    const checkStopped = () => {
      if (stop.signal.aborted) throw new AiError("AI_CANCELLED", "Grading was stopped");
    };

    try {
      config = await loadActiveProvider(db, this.options.settings);
      const model = this.createModel(config);
      const callOptions: ModelCallOptions = { timeoutMs: this.options.aiTimeoutMs, signal: stop.signal };

      const rows = await listGradingQuestions(db, job.exam_id);
      if (rows.length === 0 || rows.some((row) => row.correct_answer === null)) {
        throw new GradingFailure("EXAM_HAS_NO_ANSWER_KEY");
      }
      const questions: GradingQuestion[] = rows.map((row) => ({
        number: row.question_number,
        type: row.question_type,
        text: row.question_text,
        correctAnswer: row.correct_answer!,
        keywords: row.keywords,
        points: row.points,
      }));
      const questionIdByNumber = new Map(rows.map((row) => [row.question_number, row.question_id]));
      const numberById = new Map(rows.map((row) => [row.question_id, row.question_number]));
      const typeByNumber = new Map(rows.map((row) => [row.question_number, row.question_type]));

      let answers: Map<number, string | null>;
      let confidence: Map<number, number | null> | undefined;
      let corrected: Awaited<ReturnType<typeof listCorrectedAnswers>>;
      let gradeQuestions = questions;

      if (job.grading_skip_ocr) {
        // After a text correction: grade the stored texts of the answers without a score, no OCR.
        const stored = new Map((await listStoredAnswers(db, sheetId)).map((answer) => [answer.question_id, answer]));
        answers = new Map(
          rows.map((row) => [row.question_number, stored.get(row.question_id)?.student_answer_text ?? null]),
        );
        gradeQuestions = questions.filter((question) => {
          const answer = stored.get(questionIdByNumber.get(question.number)!);
          return answer?.score === null && answer.lecturer_score === null;
        });
        corrected = await listCorrectedAnswers(db, sheetId);
        log(`grading ${gradeQuestions.length} corrected answer(s) again, ${config.provider} ${config.model}`);
        progress(`Menilai ulang ${gradeQuestions.length} jawaban yang dikoreksi dosen (tanpa membaca PDF lagi).`);
      } else {
        const pdf = await storage.getObject(job.file_path, this.options.maxPdfBytes);
        const pages = await renderPdfPages(pdf, this.options.render);
        pageCount = pages.length;
        log(`started: ${pages.length} page(s), ${questions.length} question(s), ${config.provider} ${config.model}`);
        progress(`${pages.length} halaman, ${questions.length} soal. AI mulai membaca jawaban.`);

        const ocrPages: OcrPage[] = [];
        for (const page of pages) {
          checkStopped();
          const result = await ocrPage(model, { mime: page.mime, data: page.data }, page.pageNumber, pages.length, questions, callOptions, calls);
          ocrPages.push(result);
          const last = calls.at(-1);
          // Only entries with text count as read answers; the model also lists blank questions.
          const read = result.answers.filter((answer) => answer.text !== null && answer.text.trim() !== "").length;
          log(`OCR page ${page.pageNumber}/${pages.length}: ${read} answer(s) with text of ${result.answers.length} entr${result.answers.length === 1 ? "y" : "ies"}${last ? ` in ${(last.durationMs / 1000).toFixed(1)} s` : ""}`);
          progress(
            `Halaman ${page.pageNumber}/${pages.length} dibaca: ${read} jawaban terisi${last ? ` (${seconds(last.durationMs)})` : ""}.`,
          );
          // Every question has an answer already: the remaining pages are (nearly) empty, skip them. Not after
          // a page with a written answer, which may go on over the page break.
          const soFar = mergeOcrPages(ocrPages, questions).answers;
          const writtenOnPage = result.answers.some(
            ({ number, text }) => number === CONTINUATION || (text !== null && typeByNumber.get(number) !== "multiple_choice"),
          );
          if (
            page.pageNumber < pages.length &&
            !writtenOnPage &&
            [...soFar.values()].every((answer) => answer !== null)
          ) {
            log(`all ${questions.length} question(s) answered, skipping page(s) ${page.pageNumber + 1}-${pages.length}`);
            progress(`Semua soal sudah terjawab, halaman ${page.pageNumber + 1}–${pages.length} dilewati.`);
            break;
          }
        }
        checkStopped();
        const merged = mergeOcrPages(ocrPages, questions);
        if (merged.unknownNumbers.length > 0) log(`ignored question number(s) not on the exam: ${merged.unknownNumbers.join(", ")}`);
        answers = merged.answers;
        confidence = merged.confidence;

        // The lecturer's corrected text replaces what OCR read.
        corrected = await listCorrectedAnswers(db, sheetId);
        // Nothing read at all is far more likely a failed reading (or the wrong file) than a blank
        // sheet: fail instead of silently scoring 0.
        if (corrected.length === 0 && [...answers.values()].every((answer) => answer === null)) {
          throw new GradingFailure("NO_ANSWERS_FOUND");
        }
      }

      const toGrade = new Map(answers);
      for (const answer of corrected) {
        const number = numberById.get(answer.question_id);
        if (number !== undefined) toGrade.set(number, answer.student_answer_text);
      }
      progress("Menilai jawaban isian dan uraian…");
      const grades = await gradeAnswers(model, gradeQuestions, toGrade, callOptions, calls);
      checkStopped();

      status = await withTransaction(db, async (client) => {
        const locked = await lockJobSheet(client, sheetId);
        if (!locked || locked.grading_status !== "processing") return "discarded";
        if (locked.file_path !== job.file_path || locked.file_uploaded_at !== job.file_uploaded_at) {
          await finishJob(client, sheetId, { status: "queued" });
          return "discarded";
        }
        if (locked.verification_status === "verified") {
          await finishJob(client, sheetId, { status: "restore" });
          return "discarded";
        }

        // A correction saved while the model was working: its text was not what got graded.
        const before = new Map(corrected.map((answer) => [answer.question_id, answer]));
        const now = await listCorrectedAnswers(client, sheetId);
        const changedSince = new Set(
          now
            .filter((answer) => {
              const earlier = before.get(answer.question_id);
              return !earlier || earlier.corrected_at !== answer.corrected_at;
            })
            .map((answer) => answer.question_id),
        );

        for (const grade of grades) {
          const questionId = questionIdByNumber.get(grade.number)!;
          const stale = changedSince.has(questionId);
          await writeAnswer(client, sheetId, {
            question_id: questionId,
            text: answers.get(grade.number) ?? null,
            score: stale ? null : grade.score,
            similarity: stale ? null : grade.similarity,
            note: stale ? null : grade.note,
            ...(confidence && { confidence: confidence.get(grade.number) ?? null }),
          });
        }
        await recomputeSheetScore(client, sheetId, job.exam_id);
        await finishJob(client, sheetId, { status: "graded" });
        return "graded";
      });
    } catch (error) {
      errorCode = stop.signal.aborted ? "AI_CANCELLED" : failureCode(error);
      if (errorCode === "AI_CANCELLED") status = "discarded";
      if (errorCode === "INTERNAL_ERROR") console.error("[grading] unexpected error", error);
      await finishJob(db, sheetId, { status: "failed", error: errorCode });
      if (STOP_QUEUE_CODES.has(errorCode)) {
        const stopped = await failQueued(db, errorCode);
        if (stopped > 0) this.options.log(`${stopped} queued sheet(s) failed with ${errorCode} as well`);
      }
    }

    clearInterval(watcher);
    const elapsed = seconds(performance.now() - started);
    if (status === "graded") progress(`Selesai dinilai (${elapsed}).`, "success");
    else if (errorCode === "AI_CANCELLED") progress("Penilaian dihentikan.", "error", errorCode);
    else if (status === "failed") progress(`Gagal (${elapsed}).`, "error", errorCode ?? "INTERNAL_ERROR");
    else progress("Hasil dibuang: lembar diganti atau diverifikasi saat dinilai.", "error");
    const usage = calls.reduce((total, call) => addUsage(total, call.usage), EMPTY_USAGE);
    const durationMs = Math.round(performance.now() - started);
    this.options.log(
      `sheet ${sheetId}: ${status}${errorCode ? ` (${errorCode})` : ""} in ${(durationMs / 1000).toFixed(1)} s, ` +
        `${calls.length} model call(s)${usage.cost !== null ? `, US$${usage.cost.toFixed(6)}` : ""}`,
    );
    await insertGradingRun(db, {
      answer_sheet_id: sheetId,
      provider: config?.provider ?? null,
      model: config?.model ?? null,
      status,
      error_code: errorCode,
      page_count: pageCount,
      model_calls: calls.length,
      prompt_tokens: usage.promptTokens,
      completion_tokens: usage.completionTokens,
      cost_usd: usage.cost,
      duration_ms: durationMs,
    }).catch(() => {
      // The sheet was deleted meanwhile; nothing to record.
    });
  }
}

/** Stored in grading_error and shown to the lecturer as Indonesian text; never the provider's own message. */
function failureCode(error: unknown): string {
  if (
    error instanceof AiError ||
    error instanceof PdfRenderError ||
    error instanceof InvalidModelOutputError ||
    error instanceof GradingFailure ||
    error instanceof HttpError
  ) {
    return error.code;
  }
  return "INTERNAL_ERROR";
}
