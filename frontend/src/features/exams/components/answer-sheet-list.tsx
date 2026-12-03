"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, buttonColors, buttonVariants } from "@/components/layout/Button";
import { isGrading, useGradingRefresh } from "@/features/grading/use-grading-refresh";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils/cn";
import { extendedColor } from "@/utils/extendedColor";
import { errorMessage, gradingErrorMessage } from "../messages";
import type { AnswerSheet } from "../types/exam";
import { Alert, Badge, Card, CardHeading, formatDateTime } from "./ui";

function status(sheet: AnswerSheet, hasQuestions: boolean) {
  if (sheet.grading_status === "queued")
    return <Badge tone="neutral">Dalam antrean</Badge>;
  if (sheet.grading_status === "running")
    return <Badge tone="info">Sedang dinilai...</Badge>;
  if (sheet.grading_status === "failed")
    return (
      <span title={gradingErrorMessage(sheet.grading_error)}>
        <Badge tone="warning">Penilaian gagal</Badge>
      </span>
    );
  if (sheet.verification_status === "verified")
    return <Badge tone="success">Terverifikasi · {sheet.score}</Badge>;
  if (sheet.score !== null)
    return <Badge tone="info">Dinilai · {sheet.score}</Badge>;
  if (!sheet.has_file) return <Badge tone="neutral">Belum ada file</Badge>;
  if (!hasQuestions)
    return <Badge tone="warning">Menunggu kunci jawaban</Badge>;
  return <Badge tone="warning">Menunggu penilaian</Badge>;
}

/** The students whose answer sheets were uploaded for this exam. */
export function AnswerSheetList({
  examId,
  sheets,
  hasQuestions,
}: {
  examId: number;
  sheets: AnswerSheet[];
  hasQuestions: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  const [starting, setStarting] = useState(false);
  useGradingRefresh(sheets.some(isGrading));
  const gradable = sheets.filter(
    (sheet) =>
      sheet.has_file &&
      sheet.score === null &&
      sheet.verification_status === "pending" &&
      !isGrading(sheet),
  ).length;

  async function gradeAll() {
    setError(null);
    setStarting(true);
    try {
      await apiClient.post(`/api/exams/${examId}/answer-sheets/grade`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setStarting(false);
    }
  }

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
  return (
    <Card labelledBy="students-heading">
      <div className="flex items-center justify-between gap-2">
        <CardHeading
          id="students-heading"
          title="Mahasiswa yang akan dinilai"
        />
        <div className="flex items-center gap-2">
          <Badge tone="info">{sheets.length} mahasiswa</Badge>
          <Button
            variant="primary"
            size="sm"
            onClick={gradeAll}
            disabled={starting || !hasQuestions || gradable === 0}
          >
            {starting ? "Memulai..." : `Nilai otomatis (${gradable})`}
          </Button>
        </div>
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
                  <td className={cell}>{status(sheet, hasQuestions)}</td>
                  <td className={`${cell} whitespace-nowrap text-right`}>
                    <Link
                      href={`/answer-sheets/${sheet.answer_sheet_id}`}
                      className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mr-3 h-8")}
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
