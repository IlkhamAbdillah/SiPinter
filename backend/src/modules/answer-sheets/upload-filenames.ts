/**
 * Upload file names carry the exam code and the student's NIM:
 *   utsrekdat2026.zip          a batch of answer sheets
 *   utsrekdat2026_01.pdf       one student's answer sheet (alone or inside the ZIP)
 *   01.pdf                     the same, without the code (the upload already belongs to one exam)
 * Matching ignores letter case for the code and the extension. The NIM is kept as typed,
 * because NIMs are compared as exact text (`01` is not `1`).
 */

export const EXAM_CODE_PATTERN = /^[a-z0-9]{3,30}$/;

export type ParsedSheetFilename =
  | { kind: "zip"; examCode: string }
  /** `examCode` is null for a bare `<NIM>.pdf`. */
  | { kind: "pdf"; examCode: string | null; studentId: string };

const ZIP_NAME = /^([a-z0-9]{3,30})\.zip$/i;
const PDF_NAME = /^([a-z0-9]{3,30})_([a-z0-9]{1,30})\.pdf$/i;
const BARE_PDF_NAME = /^([a-z0-9]{1,30})\.pdf$/i;

export function parseSheetFilename(filename: string): ParsedSheetFilename | null {
  const zip = ZIP_NAME.exec(filename);
  if (zip) return { kind: "zip", examCode: zip[1]!.toLowerCase() };
  const pdf = PDF_NAME.exec(filename);
  if (pdf) return { kind: "pdf", examCode: pdf[1]!.toLowerCase(), studentId: pdf[2]! };
  const bare = BARE_PDF_NAME.exec(filename);
  if (bare) return { kind: "pdf", examCode: null, studentId: bare[1]! };
  return null;
}
