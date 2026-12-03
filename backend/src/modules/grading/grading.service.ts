import { type Database, type Queryable, withTransaction } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import type { FileStorage } from "../../lib/storage.js";
import { recomputeSheetScore } from "../answer-sheets/answer-sheets.repository.js";
import { getAccessibleAnswerSheet } from "../answer-sheets/answer-sheets.service.js";
import { getAccessibleExam } from "../exams/exams.service.js";
import { resolveActiveProvider, type SettingsDeps } from "../settings/settings.service.js";
import type { PublicUser } from "../users/users.types.js";
import { type AiClientOptions, type AiConnection, askJson } from "./ai-client.js";
import { GradingError } from "./grading.errors.js";
import {
  choiceLetter,
  collapseLoops,
  GRADE_SYSTEM,
  gradePrompt,
  gradeSchema,
  type PageAnswer,
  pageSchema,
  READ_SYSTEM,
  readPrompt,
  splitNumbered,
  UNNUMBERED,
} from "./grading.prompts.js";
import {
  claimSheet,
  countQuestionsWithoutKey,
  type GradedAnswer,
  type GradingQuestion,
  listGradingQuestions,
  lockSheetForResult,
  markExamQueued,
  markFailed,
  markIdle,
  markQueued,
  releaseQueued,
  saveGradedAnswer,
} from "./grading.repository.js";
import { pdfToImages } from "./pdf-pages.js";

const MAX_ANSWER_CHARS = 20_000;

/**
 * Grades answer sheets in the background, one at a time: a self-hosted model on one GPU gains nothing
 * from parallel requests, and free API tiers limit requests per minute. The queue is in memory; a
 * restart marks open jobs as failed (failInterruptedJobs) and the lecturer starts them again.
 */
export class GradingService {
  private tail: Promise<void> = Promise.resolve();

  constructor(
    private readonly db: Database,
    private readonly storage: FileStorage,
    private readonly settings: SettingsDeps,
    private readonly ai: Omit<AiClientOptions, "fetch"> = {},
  ) {}

  async gradeSheet(sheetId: number, user: PublicUser): Promise<void> {
    const sheet = await getAccessibleAnswerSheet(this.db, sheetId, user);
    if (!sheet.has_file) {
      throw new HttpError(404, "ANSWER_SHEET_FILE_NOT_FOUND", "No file has been uploaded for this answer sheet");
    }
    if (sheet.verification_status === "verified") {
      throw new HttpError(409, "ANSWER_SHEET_VERIFIED", "The answer sheet is already verified; set it back to pending first");
    }
    await this.assertReady(sheet.exam_id);
    if (!(await markQueued(this.db, sheetId))) {
      throw new HttpError(409, "GRADING_IN_PROGRESS", "This answer sheet is already being graded");
    }
    this.enqueue(sheetId);
  }

  /** Every sheet of the exam that has a file and no score yet. Returns how many were queued. */
  async gradeExam(examId: number, user: PublicUser): Promise<number> {
    await getAccessibleExam(this.db, examId, user);
    await this.assertReady(examId);
    const sheetIds = await markExamQueued(this.db, examId);
    for (const sheetId of sheetIds) this.enqueue(sheetId);
    return sheetIds.length;
  }

  /** Resolves when every job queued so far has finished (tests). */
  idle(): Promise<void> {
    return this.tail;
  }

  private async assertReady(examId: number): Promise<void> {
    const { questions, without_key } = await countQuestionsWithoutKey(this.db, examId);
    if (questions === 0 || without_key > 0) {
      throw new HttpError(409, "ANSWER_KEY_MISSING", "Every question needs an answer key before grading");
    }
    await this.connection();
  }

  private async connection(): Promise<AiConnection> {
    const active = await resolveActiveProvider(this.db, this.settings);
    if (!active) {
      throw new HttpError(409, "AI_PROVIDER_NOT_READY", "No usable AI provider is active; check the settings page");
    }
    if (active.provider !== "openai" && active.provider !== "self_hosted") {
      throw new HttpError(409, "AI_PROVIDER_UNSUPPORTED", "Grading supports the self_hosted and openai providers only");
    }
    return { ...active, provider: active.provider };
  }

  private enqueue(sheetId: number): void {
    this.tail = this.tail.then(() =>
      this.run(sheetId).catch((error: unknown) => {
        // Only reached when even the status update failed (database down); startup cleans it up.
        console.error(`[grading] sheet ${sheetId}:`, error instanceof Error ? error.message : "unknown error");
      }),
    );
  }

  private async run(sheetId: number): Promise<void> {
    const claimed = await claimSheet(this.db, sheetId);
    if (!claimed) {
      await releaseQueued(this.db, sheetId);
      return;
    }
    try {
      const questions = await listGradingQuestions(this.db, claimed.exam_id, sheetId);
      if (questions.length === 0 || questions.some((question) => question.correct_answer === null)) {
        throw new GradingError("ANSWER_KEY_MISSING");
      }
      const ai = await this.connection();
      const texts = await this.readAnswers(ai, questions, claimed.file_path);
      const graded: GradedAnswer[] = [];
      for (const question of questions) {
        graded.push(await this.gradeAnswer(ai, question, texts.get(question.question_number) ?? null));
      }
      await withTransaction(this.db, (client) => saveResult(client, sheetId, claimed, graded));
    } catch (error) {
      const code = errorCode(error);
      if (code === "GRADING_FAILED") {
        console.error(`[grading] sheet ${sheetId} failed:`, error instanceof Error ? error.message : "unknown error");
      }
      await markFailed(this.db, sheetId, claimed.file_path, code);
    }
  }

  /** Question number → what the student wrote. Text the lecturer corrected is used as it is. */
  private async readAnswers(
    ai: AiConnection,
    questions: GradingQuestion[],
    filePath: string,
  ): Promise<Map<number, string>> {
    const texts = new Map<number, string>();
    if (questions.some((question) => question.corrected_at === null)) {
      const known = new Set(questions.map((question) => question.question_number));
      const pages = await pdfToImages(await this.storage.getObject(filePath));
      let last: number | null = null;
      for (const image of pages) {
        const page: { answers: PageAnswer[] } = await askJson(ai, this.clientOptions(), {
          system: READ_SYSTEM,
          prompt: readPrompt(questions, last !== null),
          image,
          schemaName: "page_answers",
          schema: pageSchema,
          maxTokens: 3000,
        });
        const before: number | null = last;
        const entries: PageAnswer[] = page.answers.flatMap((entry) =>
          entry.question_number === UNNUMBERED && before !== null
            ? splitNumbered(entry.text.slice(0, MAX_ANSWER_CHARS), before, known)
            : [entry],
        );
        for (const { question_number, text } of entries) {
          const clean = collapseLoops(text.slice(0, MAX_ANSWER_CHARS)).trim();
          if (!known.has(question_number) || clean === "") continue;
          // An answer can continue on the next page.
          const earlier = texts.get(question_number);
          texts.set(question_number, (earlier ? `${earlier}\n${clean}` : clean).slice(0, MAX_ANSWER_CHARS));
          last = question_number;
        }
      }
    }
    // Far more likely a failed reading (or the wrong file) than a blank sheet: never turn it into a silent 0.
    if (texts.size === 0 && questions.every((question) => question.corrected_at === null)) {
      throw new GradingError("NO_ANSWERS_FOUND");
    }
    for (const question of questions) {
      if (question.corrected_at === null) continue;
      if (question.corrected_text === null) texts.delete(question.question_number);
      else texts.set(question.question_number, question.corrected_text);
    }
    return texts;
  }

  private async gradeAnswer(ai: AiConnection, question: GradingQuestion, text: string | null): Promise<GradedAnswer> {
    const base = { question_id: question.question_id, corrected_at: question.corrected_at, text };
    if (text === null) {
      return { ...base, score: 0, similarity: null, reasoning: "Tidak ada jawaban yang terbaca untuk soal ini." };
    }

    // Multiple choice needs no model: compare the letters.
    if (question.question_type === "multiple_choice") {
      const letter = choiceLetter(text);
      const key = question.correct_answer!;
      const correct = letter === key;
      return {
        ...base,
        text: letter ?? text,
        score: correct ? 1 : 0,
        similarity: null,
        reasoning:
          letter === null
            ? "Pilihan jawaban tidak terbaca sebagai satu huruf A–E."
            : correct
              ? `Jawaban ${letter} sesuai kunci.`
              : `Jawaban ${letter} tidak sesuai kunci (${key}).`,
      };
    }

    const grade = await askJson(ai, this.clientOptions(), {
      system: GRADE_SYSTEM,
      prompt: gradePrompt(question, text),
      schemaName: "grade",
      schema: gradeSchema,
      maxTokens: 800,
    });
    return { ...base, score: grade.score / 100, similarity: grade.similarity / 100, reasoning: grade.reasoning };
  }

  private clientOptions(): AiClientOptions {
    return { ...this.ai, fetch: this.settings.fetch };
  }
}

/** Nothing is saved when the file was replaced or the sheet verified while the model was working. */
async function saveResult(
  client: Queryable,
  sheetId: number,
  claimed: { exam_id: number; file_path: string },
  graded: GradedAnswer[],
): Promise<void> {
  const sheet = await lockSheetForResult(client, sheetId);
  if (!sheet || sheet.file_path !== claimed.file_path) return;
  if (sheet.verification_status === "pending") {
    for (const answer of graded) await saveGradedAnswer(client, sheetId, answer);
    await recomputeSheetScore(client, sheetId, claimed.exam_id);
  }
  await markIdle(client, sheetId);
}

function errorCode(error: unknown): GradingError["code"] {
  if (error instanceof GradingError) return error.code;
  if (error instanceof HttpError) {
    return error.code.startsWith("STORAGE_") ? "STORAGE_UNAVAILABLE" : "AI_PROVIDER_NOT_READY";
  }
  return "GRADING_FAILED";
}
