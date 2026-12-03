export const QUESTION_TYPES = ["multiple_choice", "short_answer", "essay"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const questionTypeLabels: Record<QuestionType, string> = {
  multiple_choice: "Pilihan ganda",
  short_answer: "Isian singkat",
  essay: "Uraian",
};

/** Tab names on the review page and column names on the results page. */
export const questionTypeTabLabels: Record<QuestionType, string> = {
  multiple_choice: "Pilihan Ganda",
  short_answer: "Isian",
  essay: "Essay",
};
export const questionTypeColumnLabels: Record<QuestionType, string> = {
  multiple_choice: "PG",
  short_answer: "Isian",
  essay: "Essay",
};

/** Value of the `tipe` column in the answer-key CSV. */
export const questionTypeCsvNames: Record<QuestionType, string> = {
  multiple_choice: "pilgan",
  short_answer: "isian",
  essay: "uraian",
};

export type Exam = {
  exam_id: number;
  lecturer_id: number;
  lecturer_name: string;
  exam_name: string;
  exam_date: string;
  exam_code: string | null;
  question_types: QuestionType[];
  question_paper: { filename: string; uploaded_at: string } | null;
  question_count: number;
  total_points: number;
  answer_sheet_count: number;
  graded_count: number;
};

export type ExamInput = {
  exam_name: string;
  exam_date: string;
  exam_code: string;
  question_types: QuestionType[];
};

export type Question = {
  question_id: number;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  points: number;
  answer_key: { correct_answer: string; keywords: string | null } | null;
};

export type AnswerKeyImport = {
  question_count: number;
  by_type: Record<QuestionType, number>;
  total_points: number;
  questions: Question[];
};

export type AnswerSheet = {
  answer_sheet_id: number;
  exam_id: number;
  student_id: string;
  student_name: string;
  verification_status: "pending" | "verified";
  has_file: boolean;
  original_filename: string | null;
  file_uploaded_at: string | null;
  /** 0–100, null until graded. */
  score: number | null;
  /** 0–100 per question type the exam has questions of; null while ungraded. */
  type_scores: Partial<Record<QuestionType, number | null>>;
  grading_status: GradingStatus;
  /** Code of the last grading failure, e.g. AI_TIMEOUT. */
  grading_error: string | null;
  graded_at: string | null;
};

export type GradingStatus = "not_graded" | "queued" | "processing" | "graded" | "failed";

/** `GET /api/exams/:examId/grading`: the exam's grading queue at a glance. */
export type GradingOverview = Record<GradingStatus, number> & {
  /** New or failed. */
  needs_grading: number;
  /** Sheets that may be graded (again), verified ones excluded. */
  regradable: number;
  provider: { provider: string; model: string } | null;
  /** Recent progress of the AI worker for this exam, newest first (kept in memory by the API). */
  progress: {
    at: string;
    student_id: string;
    message: string;
    tone: "info" | "success" | "error";
    code?: string;
  }[];
  /** Error code explaining why grading cannot start, or null. */
  blocked_by: string | null;
  sheets: {
    answer_sheet_id: number;
    student_id: string;
    grading_status: GradingStatus;
    grading_error: string | null;
    graded_at: string | null;
    score: number | null;
  }[];
};

export type SheetAnswer = {
  question_id: number;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  points: number;
  correct_answer: string | null;
  answer_id: number | null;
  student_answer_text: string | null;
  /** Fraction of `points` the grading pipeline gave (0–1), null while ungraded. */
  score: number | null;
  /** Semantic similarity to the answer key (0–1) from the pipeline. */
  similarity: number | null;
  /** The lecturer's score as a fraction of `points` (0–1); wins over `score`. */
  lecturer_score: number | null;
  lecturer_scored_at: string | null;
  /** OCR text before the lecturer's first correction. */
  original_answer_text: string | null;
  corrected_at: string | null;
  /** The AI's short reason for `score`. */
  grading_note: string | null;
  /** The lecturer's reason for `lecturer_score`. */
  lecturer_note: string | null;
  /** How sure the AI was of the OCR text (0–1); null when unknown. */
  ocr_confidence: number | null;
  /** When the lecturer confirmed the OCR text ("Konfirmasi semua"). */
  confirmed_at: string | null;
  /** Blank or low-confidence answer the lecturer has not reviewed yet. */
  needs_review: boolean;
};

export type AnswerSheetDetail = AnswerSheet & {
  exam_name: string;
  answers: SheetAnswer[];
};

export type UploadReport = {
  uploaded: { answer_sheet_id: number; student_id: string; filename: string; replaced: boolean }[];
  skipped: { filename: string; code: string; message: string }[];
  /** Sheets that went straight into the grading queue (an AI provider is active and the key is complete). */
  grading_queued: number;
};
