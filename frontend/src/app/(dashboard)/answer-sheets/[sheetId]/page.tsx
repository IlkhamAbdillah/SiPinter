import { notFound } from "next/navigation";

import { AnswerSheetReview } from "@/features/answer-sheets/components/answer-sheet-review";

export default async function AnswerSheetPage({ params }: { params: Promise<{ sheetId: string }> }) {
  const { sheetId } = await params;
  if (!/^\d{1,9}$/.test(sheetId)) notFound();

  return <AnswerSheetReview sheetId={sheetId} />;
}
