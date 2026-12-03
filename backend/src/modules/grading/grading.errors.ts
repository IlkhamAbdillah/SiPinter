/** Stored in answer_sheets.grading_error; the frontend turns the code into Indonesian text. */
export type GradingErrorCode =
  | "AI_PROVIDER_NOT_READY"
  | "AI_UNREACHABLE"
  | "AI_TIMEOUT"
  | "AI_AUTH_REJECTED"
  | "AI_RATE_LIMITED"
  | "AI_HTTP_ERROR"
  | "AI_BAD_OUTPUT"
  | "ANSWER_KEY_MISSING"
  | "NO_ANSWERS_FOUND"
  | "PDF_UNREADABLE"
  | "PDF_TOO_MANY_PAGES"
  | "STORAGE_UNAVAILABLE"
  | "INTERRUPTED"
  | "GRADING_FAILED";

/** Why a background grading job stopped. Never carries upstream bodies, keys or student text. */
export class GradingError extends Error {
  constructor(readonly code: GradingErrorCode) {
    super(code);
    this.name = "GradingError";
  }
}
