import { z } from "zod";
import { idParamSchema } from "../../lib/schemas.js";
import { VERIFICATION_STATUSES } from "./answer-sheets.types.js";

export const examSheetsParamsSchema = z.object({ examId: idParamSchema });
export const sheetParamsSchema = z.object({ sheetId: idParamSchema });
export const sheetAnswerParamsSchema = z.object({ sheetId: idParamSchema, questionId: idParamSchema });

export const createAnswerSheetSchema = z.object({
  // The student's NIM (students.student_id).
  student_id: z.string().trim().min(1).max(30),
});

export const updateAnswerSheetSchema = z.object({
  verification_status: z.enum(VERIFICATION_STATUSES),
});

/** The lecturer's correction of an OCR result. Blank text means the student left the question unanswered. */
export const correctAnswerSchema = z.object({
  student_answer_text: z
    .string()
    .max(20_000)
    .transform((text) => (text.trim() === "" ? null : text.trim())),
});

/** Points the lecturer gives one answer (0 to the question's points), or null to use the pipeline's score again. */
export const lecturerScoreSchema = z.object({
  points: z
    .number()
    .min(0)
    .max(1000)
    // Same precision as questions.points.
    .multipleOf(0.01)
    .nullable(),
});

export type LecturerScoreInput = z.infer<typeof lecturerScoreSchema>;
export type CorrectAnswerInput = z.infer<typeof correctAnswerSchema>;
export type CreateAnswerSheetInput = z.infer<typeof createAnswerSheetSchema>;
export type UpdateAnswerSheetInput = z.infer<typeof updateAnswerSheetSchema>;

/** Text fields of the multipart upload. */
export const uploadFieldsSchema = z.object({
  // Replace files of students who already have one (never a verified sheet).
  replace: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});
