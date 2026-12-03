import { parse } from "csv-parse/sync";
import { HttpError } from "../../lib/http-error.js";
import { MAX_INT } from "../../lib/schemas.js";
import { MAX_ANSWER_LENGTH, MAX_KEYWORDS_LENGTH } from "../questions/questions.schema.js";
import { CHOICE_PATTERN } from "../questions/questions.service.js";
import type { QuestionType } from "../questions/questions.types.js";

/**
 * The answer-key CSV lecturers fill in, one row per question:
 *   nomor;tipe;pertanyaan;kunci_jawaban;bobot;kata_kunci
 * `;` is the list separator of Excel with Indonesian regional settings; `,` is accepted too.
 */
export const CSV_COLUMNS = ["nomor", "tipe", "pertanyaan", "kunci_jawaban", "bobot", "kata_kunci"] as const;
const REQUIRED_COLUMNS = ["nomor", "tipe", "pertanyaan", "kunci_jawaban"] as const;
type Column = (typeof CSV_COLUMNS)[number];

export const MAX_ANSWER_KEY_ROWS = 1000;
const MAX_REPORTED_ERRORS = 100;
const MAX_QUESTION_LENGTH = 10_000;

/** Values of the `tipe` column. The Indonesian short names are what the template documents. */
const TYPE_ALIASES: Record<string, QuestionType> = {
  pilgan: "multiple_choice",
  pilihan_ganda: "multiple_choice",
  multiple_choice: "multiple_choice",
  isian: "short_answer",
  isian_singkat: "short_answer",
  short_answer: "short_answer",
  uraian: "essay",
  esai: "essay",
  essay: "essay",
};

/** Name used in the `tipe` column for each question type. */
export const TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: "pilgan",
  short_answer: "isian",
  essay: "uraian",
};

export type AnswerKeyRow = {
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  correct_answer: string;
  keywords: string | null;
  points: number;
};

export type RowError = { row: number; column?: Column; code: string; message: string };

/** UTF-8 with a BOM so Excel shows non-ASCII characters correctly; CRLF line endings for Windows. */
export function answerKeyTemplate(): string {
  return `\uFEFF${CSV_COLUMNS.join(";")}\r\n`;
}

/** Parses and validates every row. Any problem rejects the whole file with a per-row report. */
export function parseAnswerKeyCsv(content: Buffer, enabledTypes: readonly QuestionType[]): AnswerKeyRow[] {
  const text = decode(content);
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = detectDelimiter(firstLine);

  let records: { record: string[]; info: { lines: number } }[];
  try {
    records = parse(text, {
      delimiter,
      bom: true,
      info: true,
      relax_column_count: true,
      skip_empty_lines: true,
      trim: true,
    }) as unknown as { record: string[]; info: { lines: number } }[];
  } catch (error) {
    const line = typeof (error as { lines?: unknown }).lines === "number" ? (error as { lines: number }).lines : null;
    throw new HttpError(422, "INVALID_CSV", "The file could not be read as CSV", line ? { row: line } : undefined);
  }

  const [header, ...body] = records;
  if (!header) throw new HttpError(422, "EMPTY_ANSWER_KEY", "The CSV file is empty");

  const columns = new Map<Column, number>();
  header.record.forEach((name, index) => {
    const normalized = name.toLowerCase().trim().replace(/\s+/g, "_");
    if ((CSV_COLUMNS as readonly string[]).includes(normalized) && !columns.has(normalized as Column)) {
      columns.set(normalized as Column, index);
    }
  });
  const missing = REQUIRED_COLUMNS.filter((column) => !columns.has(column));
  if (missing.length > 0) {
    throw new HttpError(422, "INVALID_CSV_HEADER", "The CSV header is missing required columns", {
      missing,
      expected: CSV_COLUMNS,
    });
  }

  const dataRows = body.filter(({ record }) => record.some((cell) => cell !== ""));
  if (dataRows.length === 0) throw new HttpError(422, "EMPTY_ANSWER_KEY", "The CSV file has no questions");
  if (dataRows.length > MAX_ANSWER_KEY_ROWS) {
    throw new HttpError(422, "TOO_MANY_QUESTIONS", `An exam can have at most ${MAX_ANSWER_KEY_ROWS} questions`);
  }

  return validateAnswerKeyRows(
    dataRows.map(({ record, info }) => ({
      row: info.lines,
      cell: (column: Column) => (columns.has(column) ? (record[columns.get(column)!] ?? "") : ""),
    })),
    enabledTypes,
  );
}

/** One question as text cells, the same columns as the CSV. Used by the JSON import (PDF extraction preview). */
export type AnswerKeyCells = Partial<Record<Column, string>>;

/** Validates rows given as cells (from JSON), with the same rules and errors as the CSV import. */
export function parseAnswerKeyCells(items: AnswerKeyCells[], enabledTypes: readonly QuestionType[]): AnswerKeyRow[] {
  if (items.length === 0) throw new HttpError(422, "EMPTY_ANSWER_KEY", "The answer key has no questions");
  if (items.length > MAX_ANSWER_KEY_ROWS) {
    throw new HttpError(422, "TOO_MANY_QUESTIONS", `An exam can have at most ${MAX_ANSWER_KEY_ROWS} questions`);
  }
  return validateAnswerKeyRows(
    items.map((item, index) => ({ row: index + 1, cell: (column: Column) => (item[column] ?? "").trim() })),
    enabledTypes,
  );
}

function validateAnswerKeyRows(
  items: { row: number; cell: (column: Column) => string }[],
  enabledTypes: readonly QuestionType[],
): AnswerKeyRow[] {
  const errors: RowError[] = [];
  const rows: AnswerKeyRow[] = [];
  const seenNumbers = new Map<number, number>();

  for (const { row, cell } of items) {
    const error = (column: Column, code: string, message: string) => errors.push({ row, column, code, message });
    const before = errors.length;

    const numberText = cell("nomor");
    const questionNumber = /^\d+$/.test(numberText) ? Number(numberText) : NaN;
    if (!Number.isInteger(questionNumber) || questionNumber < 1 || questionNumber > MAX_INT) {
      error("nomor", "INVALID_NUMBER", "Question number must be a whole number from 1");
    } else if (seenNumbers.has(questionNumber)) {
      error("nomor", "DUPLICATE_NUMBER", `Question number ${questionNumber} is also used on row ${seenNumbers.get(questionNumber)}`);
    } else {
      seenNumbers.set(questionNumber, row);
    }

    const typeText = cell("tipe").toLowerCase().replace(/\s+/g, "_");
    const questionType = TYPE_ALIASES[typeText];
    if (!questionType) {
      error("tipe", "INVALID_TYPE", "Type must be pilgan, isian or uraian");
    } else if (!enabledTypes.includes(questionType)) {
      error("tipe", "TYPE_NOT_ENABLED", `Type ${TYPE_LABELS[questionType]} is not enabled for this exam`);
    }

    const questionText = cell("pertanyaan");
    if (questionText === "") error("pertanyaan", "MISSING_QUESTION", "Question text is required");
    else if (questionText.length > MAX_QUESTION_LENGTH) {
      error("pertanyaan", "TOO_LONG", `Question text is longer than ${MAX_QUESTION_LENGTH} characters`);
    }

    let correctAnswer = cell("kunci_jawaban");
    if (correctAnswer === "") {
      error("kunci_jawaban", "MISSING_ANSWER", "Answer key is required");
    } else if (correctAnswer.length > MAX_ANSWER_LENGTH) {
      error("kunci_jawaban", "TOO_LONG", `Answer key is longer than ${MAX_ANSWER_LENGTH} characters`);
    } else if (questionType === "multiple_choice") {
      if (CHOICE_PATTERN.test(correctAnswer)) correctAnswer = correctAnswer.toUpperCase();
      else error("kunci_jawaban", "INVALID_CHOICE", "Multiple-choice answer key must be one letter from A to E");
    }

    const points = parsePoints(cell("bobot"));
    if (points === null) error("bobot", "INVALID_POINTS", "Weight must be a number above 0 and at most 1000, with at most two decimals");

    const keywords = cell("kata_kunci");
    if (keywords.length > MAX_KEYWORDS_LENGTH) {
      error("kata_kunci", "TOO_LONG", `Keywords are longer than ${MAX_KEYWORDS_LENGTH} characters`);
    }

    if (errors.length > MAX_REPORTED_ERRORS) break;
    if (errors.length === before) {
      rows.push({
        question_number: questionNumber,
        question_type: questionType!,
        question_text: questionText,
        correct_answer: correctAnswer,
        // Keywords help grade free-text answers; a choice letter needs none.
        keywords: questionType === "multiple_choice" || keywords === "" ? null : keywords,
        points: points!,
      });
    }
  }

  if (errors.length > 0) {
    throw new HttpError(422, "INVALID_ANSWER_KEY", "Some rows of the answer key are invalid", {
      errors: errors.slice(0, MAX_REPORTED_ERRORS),
    });
  }
  return rows.sort((a, b) => a.question_number - b.question_number);
}

/** Empty means 1. Accepts the Indonesian decimal comma (`2,5`). */
function parsePoints(text: string): number | null {
  if (text === "") return 1;
  const normalized = text.replace(",", ".");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value > 0 && value <= 1000 ? value : null;
}

/** Excel saves "CSV UTF-8" or, with the plain "CSV" option, Windows-1252. Both are accepted. */
function decode(content: Buffer): string {
  if (content.includes(0)) {
    throw new HttpError(422, "INVALID_CSV", "The file is not a text CSV file");
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(content);
  } catch {
    return new TextDecoder("windows-1252").decode(content);
  }
}

/** Picks the separator used in the header line, outside quotes. */
function detectDelimiter(headerLine: string): string {
  const counts: Record<string, number> = { ";": 0, ",": 0, "\t": 0 };
  let quoted = false;
  for (const char of headerLine) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char in counts) counts[char]! += 1;
  }
  const [best] = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return best && best[1] > 0 ? best[0] : ";";
}
