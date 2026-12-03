import type { QuestionType } from "../questions/questions.types.js";

/** `pending` until the lecturer has reviewed the grading result. Matches the CHECK constraint in migration 0003. */
export const VERIFICATION_STATUSES = ["pending", "verified"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/** Progress of the background grading job. Matches the CHECK constraint in migration 0008. */
export type GradingStatus = "idle" | "queued" | "running" | "failed";

export type AnswerSheetSummary = {
  answer_sheet_id: number;
  exam_id: number;
  student_id: string;
  student_name: string;
  verification_status: VerificationStatus;
  /** Whether a scanned PDF has been uploaded. The storage path itself stays on the server. */
  has_file: boolean;
  /** Name of the uploaded file as the lecturer saw it. */
  original_filename: string | null;
  file_uploaded_at: string | null;
  grading_status: GradingStatus;
  /** Why the last grading attempt failed (a code), only while `grading_status` is `failed`. */
  grading_error: string | null;
  /** 0–100, or null until the sheet has been graded. */
  score: number | null;
  /**
   * 0–100 per question type the exam has questions of, with the same weighting as `score`
   * (the lecturer's score of an answer wins over the pipeline's).
   * Null while the sheet is ungraded or the pipeline left no answer scores for that type.
   */
  type_scores: Partial<Record<QuestionType, number | null>>;
};

export type SheetAnswer = {
  question_id: number;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  points: number;
  /** The answer key's correct answer, or null when the question has none yet. */
  correct_answer: string | null;
  /** Null when the sheet has no answer for this question yet. */
  answer_id: number | null;
  student_answer_text: string | null;
  /** Fraction of `points` the pipeline gave (0–1), or null while ungraded. */
  score: number | null;
  /** Semantic similarity to the answer key (0–1) from the pipeline; short answer and essay only. */
  similarity: number | null;
  /** The model's explanation for `score`, or null while ungraded. */
  reasoning: string | null;
  /** The lecturer's score as a fraction of `points` (0–1); overrides `score` when set. */
  lecturer_score: number | null;
  lecturer_scored_at: string | null;
  /** The pipeline's (OCR) text before the lecturer's first correction; null if never corrected. */
  original_answer_text: string | null;
  corrected_at: string | null;
};

export type AnswerSheetDetail = AnswerSheetSummary & {
  exam_name: string;
  answers: SheetAnswer[];
};
