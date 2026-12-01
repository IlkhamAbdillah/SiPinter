export const QUESTION_TYPES = ["multiple_choice", "short_answer", "essay"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const questionTypeLabels: Record<QuestionType, string> = {
  multiple_choice: "Pilihan ganda",
  short_answer: "Isian singkat",
  essay: "Uraian",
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
  score: number | null;
};

export type UploadReport = {
  uploaded: { answer_sheet_id: number; student_id: string; filename: string; replaced: boolean }[];
  skipped: { filename: string; code: string; message: string }[];
};
