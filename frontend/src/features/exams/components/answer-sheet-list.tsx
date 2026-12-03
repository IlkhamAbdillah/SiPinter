"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonColors, buttonVariants } from "@/components/layout/Button";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils/cn";
import { extendedColor } from "@/utils/extendedColor";
import { errorMessage, gradingErrorMessage } from "../messages";
import { formatPoints } from "../score";
import type { AnswerSheet } from "../types/exam";
import { Alert, Badge, Card, CardHeading, formatDateTime } from "./ui";

function status(
  sheet: AnswerSheet,
  hasQuestions: boolean,
  totalPoints: number,
) {
  if (sheet.verification_status === "verified")
    return (
      <Badge tone="success">
        Terverifikasi · {formatPoints(sheet.score, totalPoints)}
      </Badge>
    );
  if (sheet.grading_status === "queued")
    return <Badge tone="warning">Dalam antrean AI</Badge>;
  if (sheet.grading_status === "processing")
    return <Badge tone="warning">Sedang dinilai AI…</Badge>;
  if (sheet.score !== null)
    return (
      <Badge tone="info">
        Dinilai · {formatPoints(sheet.score, totalPoints)}
      </Badge>
    );
  if (!sheet.has_file) return <Badge tone="neutral">Belum ada file</Badge>;
  if (sheet.grading_status === "failed")
    return (
      <span title={gradingErrorMessage(sheet.grading_error)}>
        <Badge tone="error">
          Gagal · {gradingErrorMessage(sheet.grading_error)}
        </Badge>
      </span>
    );
  if (sheet.grading_status === "graded")
    return <Badge tone="warning">Perlu nilai dosen</Badge>;
  if (!hasQuestions)
    return <Badge tone="warning">Menunggu kunci jawaban</Badge>;
  return <Badge tone="warning">Menunggu penilaian</Badge>;
}

/** The students whose answer sheets were uploaded for this exam. */
/** Sheets the AI can grade: with a PDF, not verified, not already queued. */
export function canPickForGrading(sheet: AnswerSheet): boolean {
  return (
    sheet.has_file &&
    sheet.verification_status !== "verified" &&
    sheet.grading_status !== "queued" &&
    sheet.grading_status !== "processing"
  );
}

export function AnswerSheetList({
  sheets,
  hasQuestions,
  totalPoints,
  selection,
}: {
  sheets: AnswerSheet[];
  hasQuestions: boolean;
  /** The exam's total points: scores show as points out of it. */
  totalPoints: number;
  /** Checkboxes to pick sheets for AI grading; left out when grading is not possible. */
  selection?: { selected: Set<number>; onChange: (next: Set<number>) => void };
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  async function remove(sheet: AnswerSheet) {
    if (
      !window.confirm(
        `Hapus lembar jawaban ${sheet.student_id} - ${sheet.student_name}? Nilainya ikut terhapus.`,
      )
    ) {
      return;
    }
    setError(null);
    setDeleting(sheet.answer_sheet_id);
    try {
      await apiClient.delete(`/api/answer-sheets/${sheet.answer_sheet_id}`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setDeleting(null);
    }
  }

  const cell = "px-3 py-2 text-left";
  const pickable = sheets
    .filter(canPickForGrading)
    .map((sheet) => sheet.answer_sheet_id);
  const allPicked =
    pickable.length > 0 && pickable.every((id) => selection?.selected.has(id));
  function toggle(id: number) {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selection.onChange(next);
  }
  const checkboxStyle = { accentColor: extendedColor.action.primary };
  return (
    <Card labelledBy="students-heading">
      <div className="flex items-center justify-between gap-2">
        <CardHeading
          id="students-heading"
          title="Mahasiswa yang akan dinilai"
        />
        <Badge tone="info">{sheets.length} mahasiswa</Badge>
      </div>
      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {sheets.length === 0 ? (
        <p
          className="mt-4 font-inter-regular text-xs"
          style={{ color: extendedColor.text.secondary }}
        >
          Belum ada lembar jawaban. Daftar mahasiswa muncul setelah lembar
          jawaban diunggah.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] font-inter-regular text-xs">
            <thead style={{ color: extendedColor.text.secondary }}>
              <tr
                className="border-b"
                style={{ borderColor: extendedColor.border.default }}
              >
                {selection && (
                  <th className="w-8 px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua mahasiswa untuk dinilai AI"
                      checked={allPicked}
                      disabled={pickable.length === 0}
                      onChange={() =>
                        selection.onChange(
                          allPicked ? new Set() : new Set(pickable),
                        )
                      }
                      className="size-4 cursor-pointer disabled:cursor-not-allowed"
                      style={checkboxStyle}
                    />
                  </th>
                )}
                <th className={cell}>NIM</th>
                <th className={cell}>Nama</th>
                <th className={cell}>File</th>
                <th className={cell}>Status</th>
                <th className={`${cell} text-right`}>Aksi</th>
              </tr>
            </thead>
            <tbody style={{ color: extendedColor.text.primary }}>
              {sheets.map((sheet) => (
                <tr
                  key={sheet.answer_sheet_id}
                  className="border-b"
                  style={{ borderColor: extendedColor.border.default }}
                >
                  {selection && (
                    <td className="w-8 px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${sheet.student_id} - ${sheet.student_name} untuk dinilai AI`}
                        checked={selection.selected.has(sheet.answer_sheet_id)}
                        disabled={!canPickForGrading(sheet)}
                        onChange={() => toggle(sheet.answer_sheet_id)}
                        className="size-4 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                        style={checkboxStyle}
                      />
                    </td>
                  )}
                  <td className={`${cell} font-iosevka-charon-mono-bold`}>
                    {sheet.student_id}
                  </td>
                  <td className={cell}>{sheet.student_name}</td>
                  <td
                    className={cell}
                    style={{ color: extendedColor.text.secondary }}
                  >
                    {sheet.has_file && sheet.file_uploaded_at
                      ? formatDateTime(sheet.file_uploaded_at)
                      : "-"}
                  </td>
                  <td className={cell}>
                    {status(sheet, hasQuestions, totalPoints)}
                  </td>
                  <td className={`${cell} whitespace-nowrap text-right`}>
                    <Link
                      href={`/answer-sheets/${sheet.answer_sheet_id}`}
                      className={cn(
                        buttonVariants({ variant: "secondary", size: "sm" }),
                        "mr-3 h-8",
                      )}
                      style={buttonColors.secondary}
                    >
                      Lihat detail
                    </Link>
                    <button
                      type="button"
                      onClick={() => remove(sheet)}
                      disabled={deleting === sheet.answer_sheet_id}
                      className="cursor-pointer underline-offset-2 hover:underline disabled:opacity-50"
                      style={{ color: extendedColor.status.error }}
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
