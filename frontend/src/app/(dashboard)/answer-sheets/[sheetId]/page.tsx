import { notFound } from "next/navigation";

import { AnswerSheetReview } from "@/features/answer-sheets/components/answer-sheet-review";
import type { AnswerSheet, AnswerSheetDetail } from "@/features/exams/types/exam";
import { serverGet } from "@/lib/server-api";

export default async function AnswerSheetPage({ params }: { params: Promise<{ sheetId: string }> }) {
  const { sheetId } = await params;
  if (!/^\d{1,9}$/.test(sheetId)) notFound();

  const sheet = await serverGet<AnswerSheetDetail>(`/api/answer-sheets/${sheetId}`);
  // The other students of the same exam, for the student switcher.
  const sheets = await serverGet<AnswerSheet[]>(`/api/exams/${sheet.exam_id}/answer-sheets`);

  return <AnswerSheetReview sheet={sheet} sheets={sheets} />;
}
