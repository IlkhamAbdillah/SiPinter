/**
 * Recent progress of the grading worker per exam, shown live on the exam page. Kept in memory
 * only (the worker runs in this process); a restart starts with an empty log.
 */

export type ProgressEntry = {
  at: string;
  student_id: string;
  /** Indonesian, for the lecturer. */
  message: string;
  tone: "info" | "success" | "error";
  /** Error code when tone is "error". */
  code?: string;
};

const MAX_ENTRIES = 40;
const logs = new Map<number, ProgressEntry[]>();

export function recordProgress(examId: number, entry: Omit<ProgressEntry, "at">): void {
  const list = logs.get(examId) ?? [];
  list.push({ at: new Date().toISOString(), ...entry });
  if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
  logs.set(examId, list);
}

/** Newest first. */
export function progressOf(examId: number): ProgressEntry[] {
  return [...(logs.get(examId) ?? [])].reverse();
}
