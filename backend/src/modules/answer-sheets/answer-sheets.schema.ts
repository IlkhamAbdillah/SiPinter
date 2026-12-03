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

/** Longest answer text, the same limit as the OCR output. */
export const MAX_ANSWER_TEXT = 10_000;

/** The lecturer's correction of an OCR result. To score an unanswered question 0, set its score instead. */
export const correctAnswerSchema = z.object({
  student_answer_text: z
    .string()
    .trim()
    .min(1, "The answer text cannot be empty")
    .max(MAX_ANSWER_TEXT, `The answer text can have at most ${MAX_ANSWER_TEXT} characters`),
});

/**
 * Points the lecturer gives one answer (0 to the question's points) with the reason (`note`,
 * required), or `points: null` to use the pipeline's score again.
 */
export const lecturerScoreSchema = z
  .object({
    points: z
      .number()
      .min(0)
      .max(1000)
      // Same precision as questions.points.
      .multipleOf(0.01)
      .nullable(),
    note: z.string().trim().max(1000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.points !== null && !value.note) {
      ctx.addIssue({ code: "custom", path: ["note"], message: "A note explaining the score is required" });
    }
  });

/** Sheets of one exam to verify together; all of them or none. */
export const verifySheetsSchema = z.object({
  sheet_ids: z.array(idParamSchema).min(1).max(1000),
});
export type VerifySheetsInput = z.infer<typeof verifySheetsSchema>;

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
