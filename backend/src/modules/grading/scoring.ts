import type { VisionModel } from "./ai-client.js";
import { GRADE_JSON_SCHEMA, gradeOutputSchema, InvalidModelOutputError } from "./grading.schema.js";
import type { AiCallLog, AnswerGrade, GradingQuestion, OcrAnswers } from "./grading.types.js";
import { completeJson, type ModelCallOptions } from "./model-json.js";
import { GRADE_SYSTEM_PROMPT, gradePrompt } from "./prompts.js";

/** Items per grading request: keeps prompts and outputs short enough for any model. */
const GRADE_BATCH_SIZE = 15;

/** "b", "(B)", "B." → "B"; anything else → null. */
export function normalizeChoice(text: string): string | null {
  const match = /^\(?\s*([A-Ea-e])\s*[).]?$/.exec(text.trim());
  return match ? match[1]!.toUpperCase() : null;
}

/** Lowercase, Unicode-normalized, punctuation dropped, single spaces. Used for exact matches. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Grades what does not need the model: blank answers, multiple choice and short answers that
 * match the key exactly. Returns null when the model has to decide.
 */
export function gradeWithoutModel(question: GradingQuestion, answer: string | null): AnswerGrade | null {
  if (answer === null) {
    return {
      number: question.number,
      score: 0,
      similarity: question.type === "multiple_choice" ? null : 0,
      note: "Tidak dijawab atau tidak terbaca.",
      source: "code",
    };
  }
  if (question.type === "multiple_choice") {
    const choice = normalizeChoice(answer);
    const key = question.correctAnswer.toUpperCase();
    if (choice === null) {
      return { number: question.number, score: 0, similarity: null, note: `Jawaban "${answer}" bukan satu pilihan A–E. Kunci: ${key}.`, source: "code" };
    }
    return choice === key
      ? { number: question.number, score: 1, similarity: null, note: `Jawaban ${choice} sesuai kunci.`, source: "code" }
      : { number: question.number, score: 0, similarity: null, note: `Jawaban ${choice}, kunci ${key}.`, source: "code" };
  }
  if (question.type === "short_answer" && normalizeText(answer) === normalizeText(question.correctAnswer)) {
    return { number: question.number, score: 1, similarity: 1, note: "Sama dengan kunci jawaban.", source: "code" };
  }
  return null;
}

/** Grades every exam question: code first, the model for the rest (in batches). */
export async function gradeAnswers(
  model: VisionModel,
  questions: GradingQuestion[],
  answers: OcrAnswers,
  options: ModelCallOptions,
  log: AiCallLog[],
): Promise<AnswerGrade[]> {
  const grades = new Map<number, AnswerGrade>();
  const pending: { question: GradingQuestion; answer: string }[] = [];
  for (const question of questions) {
    const answer = answers.get(question.number) ?? null;
    const grade = gradeWithoutModel(question, answer);
    if (grade) grades.set(question.number, grade);
    else pending.push({ question, answer: answer! });
  }

  for (let start = 0; start < pending.length; start += GRADE_BATCH_SIZE) {
    const batch = pending.slice(start, start + GRADE_BATCH_SIZE);
    const output = await completeJson(
      model,
      `grade:${batch.map((item) => item.question.number).join(",")}`,
      { system: GRADE_SYSTEM_PROMPT, prompt: gradePrompt(batch) },
      { schema: gradeOutputSchema, jsonSchema: GRADE_JSON_SCHEMA },
      options,
      log,
    );
    const returned = new Map(output.grades.map((grade) => [grade.number, grade]));
    for (const { question } of batch) {
      const grade = returned.get(question.number);
      if (!grade) throw new InvalidModelOutputError(`The model did not grade question ${question.number}`);
      grades.set(question.number, {
        number: question.number,
        score: clamp01(grade.score),
        similarity: clamp01(grade.similarity),
        note: grade.reason.trim(),
        source: "ai",
      });
    }
  }

  return questions.map((question) => grades.get(question.number)!);
}

/**
 * Sheet score 0–100: Σ(score × points) / Σpoints × 100, rounded to two decimals, the same formula
 * as the answer-sheet summaries. Null while a question has no grade.
 */
export function sheetScore(questions: GradingQuestion[], grades: AnswerGrade[]): number | null {
  const byNumber = new Map(grades.map((grade) => [grade.number, grade]));
  let earned = 0;
  let total = 0;
  for (const question of questions) {
    const grade = byNumber.get(question.number);
    if (!grade) return null;
    earned += grade.score * question.points;
    total += question.points;
  }
  return total === 0 ? null : Math.round((earned / total) * 100 * 100) / 100;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
