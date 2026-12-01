import type { QuestionType } from "../questions/questions.types.js";

export type Exam = {
  exam_id: number;
  lecturer_id: number;
  exam_name: string;
  /** `YYYY-MM-DD`. Read as text so the date never shifts with the server's time zone. */
  exam_date: string;
  /** Lowercase letters and digits; uploaded file names start with it. Null for exams created before codes existed. */
  exam_code: string | null;
  /** Question types the lecturer ticked; the answer-key CSV may only use these. */
  question_types: QuestionType[];
};

export type QuestionPaperInfo = {
  filename: string;
  uploaded_at: string;
};

export type ExamSummary = Exam & {
  lecturer_name: string;
  /** The question paper PDF, if uploaded. Its storage path stays on the server. */
  question_paper: QuestionPaperInfo | null;
  question_count: number;
  /** Sum of the questions' weights (`points`). */
  total_points: number;
  answer_sheet_count: number;
  /** Answer sheets that already have a score. */
  graded_count: number;
};
