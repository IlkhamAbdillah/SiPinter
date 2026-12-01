/** Same rule as the API: lowercase letters and digits, no `_` (it separates the code from the NIM). */
export const EXAM_CODE_PATTERN = /^[a-z0-9]{3,30}$/;

/**
 * Suggests an exam code from the exam name, e.g. "UTS Rekayasa Data 2026" → "utsrekdat2026":
 * short all-caps words and numbers are kept, other words contribute their first three letters.
 */
export function suggestExamCode(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const code = words
    .map((word) => {
      if (/^\d+$/.test(word)) return word;
      if (word.length <= 4 && word === word.toUpperCase()) return word;
      return word.slice(0, 3);
    })
    .join("")
    .toLowerCase();
  return code.slice(0, 30);
}
