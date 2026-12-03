"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { buttonColors, buttonVariants } from "@/components/layout/Button";
import { Alert, Badge } from "@/features/exams/components/ui";
import { codeMessage, errorMessage } from "@/features/exams/messages";
import { formatPoints } from "@/features/exams/score";
import { type AnswerSheet, type QuestionType, questionTypeColumnLabels } from "@/features/exams/types/exam";
import { ApiError, apiClient } from "@/lib/api-client";
import { cn } from "@/utils/cn";
import { extendedColor } from "@/utils/extendedColor";

const cellClass = "whitespace-nowrap px-3 py-2.5 text-left";

type StatusFilter = "all" | "pending" | "verified" | "not_graded";

const filterLabels: Record<StatusFilter, string> = {
  all: "Semua status",
  pending: "Belum diverifikasi",
  verified: "Terverifikasi",
  not_graded: "Belum dinilai",
};

function matches(sheet: AnswerSheet, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "not_graded") return sheet.score === null;
  if (filter === "verified") return sheet.verification_status === "verified";
  return sheet.score !== null && sheet.verification_status !== "verified";
}

/** Final-score table with a status filter and bulk verification of the ticked, graded sheets. */
export function ResultsTable({
  examId,
  sheets,
  types,
  typePoints,
  totalPoints,
  passingScore,
}: {
  examId: number;
  sheets: AnswerSheet[];
  types: QuestionType[];
  typePoints: Partial<Record<QuestionType, number>>;
  totalPoints: number;
  passingScore: number;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const shown = useMemo(() => sheets.filter((sheet) => matches(sheet, filter)), [sheets, filter]);
  // Only graded sheets that are still pending can be verified.
  const verifiable = shown.filter((sheet) => sheet.score !== null && sheet.verification_status !== "verified");
  const tickedShown = verifiable.filter((sheet) => ticked.has(sheet.answer_sheet_id));
  const allTicked = verifiable.length > 0 && tickedShown.length === verifiable.length;

  function toggle(id: number) {
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function verifyTicked() {
    const ids = tickedShown.map((sheet) => sheet.answer_sheet_id);
    if (ids.length === 0) return;
    if (!window.confirm(`Verifikasi ${ids.length} lembar jawaban sekaligus? Nilai yang terverifikasi masuk rekap akhir.`)) {
      return;
    }
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      await apiClient.post(`/api/exams/${examId}/answer-sheets/verify`, { sheet_ids: ids });
      setTicked(new Set());
      setDone(`${ids.length} lembar jawaban terverifikasi.`);
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "SHEETS_NOT_VERIFIABLE" && Array.isArray(caught.details)) {
        const problems = (caught.details as { student_id: string | null; reason: string }[])
          .map((problem) => `${problem.student_id ?? "?"}: ${codeMessage(problem.reason)}`)
          .join("; ");
        setError(`${errorMessage(caught)} ${problems}`);
      } else {
        setError(errorMessage(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3 text-xs">
        <label htmlFor="status-filter" className="font-inter-bold text-[11px]" style={{ color: extendedColor.text.primary }}>
          Status:
        </label>
        <select
          id="status-filter"
          value={filter}
          onChange={(event) => setFilter(event.target.value as StatusFilter)}
          className="rounded-lg border px-3 py-2 font-inter-regular text-xs outline-none"
          style={{
            backgroundColor: extendedColor.surface.default,
            borderColor: extendedColor.border.default,
            color: extendedColor.text.primary,
          }}
        >
          {(Object.keys(filterLabels) as StatusFilter[]).map((key) => (
            <option key={key} value={key}>
              {filterLabels[key]} ({sheets.filter((sheet) => matches(sheet, key)).length})
            </option>
          ))}
        </select>
        <span className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void verifyTicked()}
            disabled={busy || tickedShown.length === 0}
            className={cn(buttonVariants({ variant: "primary", size: "sm" }))}
            style={buttonColors.primary}
          >
            {busy ? "Memverifikasi…" : `Verifikasi terpilih (${tickedShown.length})`}
          </button>
          <a
            href={`/api/exams/${examId}/answer-sheets/export.xlsx`}
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
            style={buttonColors.secondary}
            download
          >
            Ekspor Excel
          </a>
        </span>
      </div>
      {(error || done) && (
        <div className="px-4 pb-3">{error ? <Alert tone="error">{error}</Alert> : <Alert tone="success">{done}</Alert>}</div>
      )}

      {shown.length === 0 ? (
        <p className="px-4 pb-4 font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
          Tidak ada lembar jawaban dengan status ini.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] font-inter-regular text-xs">
            <thead style={{ backgroundColor: extendedColor.surface.subtle, color: extendedColor.text.secondary }}>
              <tr className="border-y" style={{ borderColor: extendedColor.border.default }}>
                <th className={cellClass}>
                  <input
                    type="checkbox"
                    aria-label="Pilih semua yang bisa diverifikasi"
                    checked={allTicked}
                    disabled={verifiable.length === 0}
                    onChange={() =>
                      setTicked(allTicked ? new Set() : new Set(verifiable.map((sheet) => sheet.answer_sheet_id)))
                    }
                    style={{ accentColor: extendedColor.action.primary }}
                  />
                </th>
                <th className={cellClass}>No</th>
                <th className={cellClass}>NIM</th>
                <th className={cellClass}>Nama</th>
                {types.map((type) => (
                  <th key={type} className={`${cellClass} text-right`}>
                    {questionTypeColumnLabels[type]}
                  </th>
                ))}
                <th className={`${cellClass} text-right`}>Total</th>
                <th className={cellClass}>Status</th>
              </tr>
            </thead>
            <tbody style={{ color: extendedColor.text.primary }}>
              {shown.map((sheet, index) => {
                const canVerify = sheet.score !== null && sheet.verification_status !== "verified";
                return (
                  <tr key={sheet.answer_sheet_id} className="border-b" style={{ borderColor: extendedColor.border.default }}>
                    <td className={cellClass}>
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${sheet.student_name}`}
                        checked={canVerify && ticked.has(sheet.answer_sheet_id)}
                        disabled={!canVerify}
                        onChange={() => toggle(sheet.answer_sheet_id)}
                        style={{ accentColor: extendedColor.action.primary }}
                      />
                    </td>
                    <td className={cellClass}>{index + 1}</td>
                    <td className={`${cellClass} font-iosevka-charon-mono-bold`}>{sheet.student_id}</td>
                    <td className={cellClass}>
                      <Link
                        href={`/answer-sheets/${sheet.answer_sheet_id}`}
                        className="underline-offset-2 hover:underline"
                        style={{ color: extendedColor.action.primary }}
                      >
                        {sheet.student_name}
                      </Link>
                    </td>
                    {types.map((type) => (
                      <td key={type} className={`${cellClass} text-right`}>
                        {formatPoints(sheet.type_scores[type] ?? null, typePoints[type] ?? 0)}
                      </td>
                    ))}
                    <td className={`${cellClass} text-right font-inter-bold`}>{formatPoints(sheet.score, totalPoints)}</td>
                    <td className={cellClass}>
                      <ResultBadge sheet={sheet} passingScore={passingScore} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ResultBadge({ sheet, passingScore }: { sheet: AnswerSheet; passingScore: number }) {
  if (sheet.score === null) return <Badge tone="neutral">Belum dinilai</Badge>;
  if (sheet.verification_status !== "verified") return <Badge tone="warning">Menunggu verifikasi</Badge>;
  return sheet.score >= passingScore ? <Badge tone="success">Lulus</Badge> : <Badge tone="error">Belum lulus</Badge>;
}
