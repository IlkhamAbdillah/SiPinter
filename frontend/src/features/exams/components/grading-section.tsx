"use client";

import { useEffect, useState } from "react";
import type { AnswerSheet, GradingOverview } from "../types/exam";
import { AnswerSheetList, canPickForGrading } from "./answer-sheet-list";
import { GradingCard } from "./grading-card";

/** The AI grading card and the student list share which students are ticked for grading. */
export function GradingSection({
  examId,
  sheets,
  hasQuestions,
  totalPoints,
  grading,
  isAdmin,
}: {
  examId: number;
  sheets: AnswerSheet[];
  hasQuestions: boolean;
  totalPoints: number;
  grading: GradingOverview | null;
  isAdmin: boolean;
}) {
  const [selected, setSelected] = useState<Set<number>>(new Set());

  // Drop ticks of sheets that can no longer be picked (queued, verified, deleted).
  useEffect(() => {
    setSelected((current) => {
      const pickable = new Set(sheets.filter(canPickForGrading).map((sheet) => sheet.answer_sheet_id));
      const next = new Set([...current].filter((id) => pickable.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [sheets]);

  const canGrade = grading !== null && sheets.length > 0 && !grading.blocked_by;
  return (
    <>
      {grading && sheets.length > 0 && (
        <GradingCard
          examId={examId}
          initial={grading}
          isAdmin={isAdmin}
          selectedIds={[...selected]}
          onQueued={() => setSelected(new Set())}
        />
      )}
      <AnswerSheetList
        sheets={sheets}
        hasQuestions={hasQuestions}
        totalPoints={totalPoints}
        selection={canGrade ? { selected, onChange: setSelected } : undefined}
      />
    </>
  );
}
