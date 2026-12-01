import { type Database, withTransaction } from "../../config/database.js";
import { HttpError } from "../../lib/http-error.js";
import { isUniqueViolation } from "../../lib/pg-errors.js";
import {
  deleteAnswerKey,
  findQuestion,
  insertQuestion,
  updateQuestion,
  upsertAnswerKey,
} from "./questions.repository.js";
import type { AnswerKeyInput, CreateQuestionInput, UpdateQuestionInput } from "./questions.schema.js";
import type { Question, QuestionType } from "./questions.types.js";

export const questionNotFound = () => new HttpError(404, "QUESTION_NOT_FOUND", "Question not found");

/** Multiple-choice answers are one option letter. */
export const CHOICE_PATTERN = /^[A-E]$/i;

function assertTypeEnabled(enabled: readonly QuestionType[], type: QuestionType | undefined): void {
  if (type && !enabled.includes(type)) {
    throw new HttpError(422, "QUESTION_TYPE_NOT_ENABLED", "This question type is not enabled for the exam", {
      question_types: enabled,
    });
  }
}

/** Upper-cases a valid choice letter; rejects anything else for multiple choice. */
function normalizeKey(type: QuestionType, key: AnswerKeyInput): AnswerKeyInput {
  if (type !== "multiple_choice") return key;
  if (!CHOICE_PATTERN.test(key.correct_answer)) {
    throw new HttpError(422, "INVALID_CHOICE", "A multiple-choice answer key must be one letter from A to E");
  }
  return { ...key, correct_answer: key.correct_answer.toUpperCase() };
}

// A question and its answer key are saved together or not at all.
export async function createQuestion(
  db: Database,
  exam: { exam_id: number; question_types: QuestionType[] },
  input: CreateQuestionInput,
): Promise<Question> {
  const { answer_key, ...question } = input;
  const examId = exam.exam_id;
  assertTypeEnabled(exam.question_types, question.question_type);
  const key = answer_key && normalizeKey(question.question_type, answer_key);
  return withQuestionNumberCheck(() =>
    withTransaction(db, async (client) => {
      const questionId = await insertQuestion(client, examId, question);
      if (key) await upsertAnswerKey(client, questionId, key);
      return (await findQuestion(client, examId, questionId))!;
    }),
  );
}

export async function editQuestion(
  db: Database,
  exam: { exam_id: number; question_types: QuestionType[] },
  questionId: number,
  input: UpdateQuestionInput,
): Promise<Question> {
  const { answer_key, ...question } = input;
  const examId = exam.exam_id;
  assertTypeEnabled(exam.question_types, question.question_type);
  return withQuestionNumberCheck(() =>
    withTransaction(db, async (client) => {
      if (!(await updateQuestion(client, examId, questionId, question))) throw questionNotFound();
      if (answer_key === null) {
        await deleteAnswerKey(client, questionId);
      } else if (answer_key) {
        const { question_type } = (await findQuestion(client, examId, questionId))!;
        await upsertAnswerKey(client, questionId, normalizeKey(question_type, answer_key));
      }
      return (await findQuestion(client, examId, questionId))!;
    }),
  );
}

async function withQuestionNumberCheck<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isUniqueViolation(error, "unique_question_number")) {
      throw new HttpError(409, "QUESTION_NUMBER_TAKEN", "This exam already has a question with that number");
    }
    throw error;
  }
}
