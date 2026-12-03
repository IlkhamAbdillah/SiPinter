import type { QuestionType } from "../questions/questions.types.js";
import type { CompletionUsage } from "./ai-client.js";

/** One exam question with its answer key, as the grading pipeline needs it. */
export type GradingQuestion = {
  number: number;
  type: QuestionType;
  text: string;
  correctAnswer: string;
  keywords: string | null;
  points: number;
};

/** What the student wrote per question number; null = blank or unreadable. */
export type OcrAnswers = Map<number, string | null>;

export type AnswerGrade = {
  number: number;
  /** Fraction of the question's points, 0–1. */
  score: number;
  /** Semantic similarity to the answer key, 0–1; null for multiple choice. */
  similarity: number | null;
  /** Short reason in Indonesian, shown to the lecturer. */
  note: string | null;
  /** `code` = decided without the model (multiple choice, exact match, blank). */
  source: "code" | "ai";
};

export type AiCallLog = {
  step: string;
  durationMs: number;
  usage: CompletionUsage;
  model: string | null;
  attempts: number;
};
