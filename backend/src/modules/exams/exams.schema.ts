import { z } from "zod";
import { idParamSchema } from "../../lib/schemas.js";
import { EXAM_CODE_PATTERN } from "../answer-sheets/upload-filenames.js";
import { QUESTION_TYPES } from "../questions/questions.types.js";

export const examParamsSchema = z.object({ examId: idParamSchema });

const examCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(EXAM_CODE_PATTERN, "Use 3-30 lowercase letters and digits only (no spaces or _)");

const questionTypesSchema = z
  .array(z.enum(QUESTION_TYPES))
  .min(1, "Select at least one question type")
  // Keep a stable order and drop duplicates.
  .transform((types) => QUESTION_TYPES.filter((type) => types.includes(type)));

export const createExamSchema = z.object({
  exam_name: z.string().trim().min(1).max(255),
  exam_date: z.iso.date(),
  exam_code: examCodeSchema,
  question_types: questionTypesSchema,
});

export const updateExamSchema = createExamSchema
  .partial()
  .refine((input) => Object.values(input).some((value) => value !== undefined), "Provide at least one field");

export type CreateExamInput = z.infer<typeof createExamSchema>;
export type UpdateExamInput = z.infer<typeof updateExamSchema>;
