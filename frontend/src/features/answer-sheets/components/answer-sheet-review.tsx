"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/layout/Button";
import { errorMessage, gradingErrorMessage } from "@/features/exams/messages";
import { Alert, Badge, TabButton } from "@/features/exams/components/ui";
import {
  type AnswerSheet,
  type AnswerSheetDetail,
  QUESTION_TYPES,
  type QuestionType,
  questionTypeTabLabels,
} from "@/features/exams/types/exam";
import { apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";

import { AnswerCorrectionList } from "./answer-correction-list";
import {
  formatScore,
  QuestionTypeReview,
  ScoreFooter,
  type UnsavedScore,
} from "./question-type-review";

type ReviewTab = "sheet" | QuestionType;

/** Same interval as the grading card on the exam page. */
const POLL_MS = 4000;

/** Review of one student's answer sheet: the scanned PDF beside the OCR answers, and the grading per question type. */
export function AnswerSheetReview({
  sheet,
  sheets,
}: {
  sheet: AnswerSheetDetail;
  sheets: AnswerSheet[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<ReviewTab>("sheet");
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [regrading, setRegrading] = useState(false);
  // Scores typed on the Isian/Uraian tab but not saved yet; "Verifikasi nilai" saves them first.
  const unsaved = useRef(new Map<number, UnsavedScore>());
  const [confirming, setConfirming] = useState(false);

  const types = QUESTION_TYPES.filter((type) =>
    sheet.answers.some((answer) => answer.question_type === type),
  );
  const verified = sheet.verification_status === "verified";
  // Final score in points out of the exam's total points (the API stores it as 0–100).
  const totalPoints = sheet.answers.reduce((sum, answer) => sum + answer.points, 0);
  const inQueue =
    sheet.grading_status === "queued" || sheet.grading_status === "processing";

  // While the AI works on this sheet, reload it until the result is in.
  useEffect(() => {
    if (!inQueue) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [inQueue, router]);

  async function regrade() {
    if (
      !window.confirm(
        "Nilai ulang lembar ini dengan AI? Skor dan alasan dari AI diganti. Teks yang sudah Anda koreksi dan nilai dosen tetap dipakai.",
      )
    )
      return;
    setError(null);
    setRegrading(true);
    try {
      await apiClient.post(`/api/exams/${sheet.exam_id}/grading`, {
        sheet_ids: [sheet.answer_sheet_id],
      });
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRegrading(false);
    }
  }

  async function toggleVerification() {
    setError(null);
    setVerifying(true);
    try {
      if (!verified) {
        const missingNote = [...unsaved.current].find(([, score]) => score.points !== null && score.note === "");
        if (missingNote) {
          const number = sheet.answers.find((answer) => answer.question_id === missingNote[0])?.question_number;
          setError(`Isi catatan alasan untuk nilai soal no. ${number ?? "?"} sebelum verifikasi.`);
          return;
        }
        for (const [questionId, score] of unsaved.current) {
          await apiClient.put(
            `/api/answer-sheets/${sheet.answer_sheet_id}/answers/${questionId}/score`,
            score.points === null ? { points: null } : score,
          );
        }
        unsaved.current.clear();
      }
      // The API also keeps the system score of every unscored short answer/essay as the lecturer's.
      await apiClient.patch(`/api/answer-sheets/${sheet.answer_sheet_id}`, {
        verification_status: verified ? "pending" : "verified",
      });
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setVerifying(false);
    }
  }

  const needsReview = sheet.answers.filter((answer) => answer.needs_review).length;

  async function confirmAll() {
    setError(null);
    setConfirming(true);
    try {
      await apiClient.post(`/api/answer-sheets/${sheet.answer_sheet_id}/answers/confirm`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <Link
        href={`/exams/${sheet.exam_id}`}
        className="font-inter-regular text-xs"
        style={{ color: extendedColor.action.primary }}
      >
        <Button variant="primary" size="sm" className="mr-3 mb-5 h-8">
          ← Kembali ke {sheet.exam_name}
        </Button>
      </Link>

      <header className="space-y-3">
        <div>
          <h1
            className="font-inter-bold text-4xl"
            style={{ color: extendedColor.text.primary }}
          >
            Penilaian
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="student"
            className="font-inter-bold text-[11px]"
            style={{ color: extendedColor.text.primary }}
          >
            Mahasiswa:
          </label>
          <select
            id="student"
            value={sheet.answer_sheet_id}
            onChange={(event) =>
              router.push(`/answer-sheets/${event.target.value}`)
            }
            className="min-w-52 rounded-lg border px-3 py-2 font-inter-regular text-xs outline-none focus:ring-2"
            style={
              {
                backgroundColor: extendedColor.surface.default,
                borderColor: extendedColor.border.default,
                color: extendedColor.text.primary,
                "--tw-ring-color": extendedColor.status["info-surface"],
              } as React.CSSProperties
            }
          >
            {sheets.map((option) => (
              <option
                key={option.answer_sheet_id}
                value={option.answer_sheet_id}
              >
                {option.student_id} - {option.student_name}
              </option>
            ))}
          </select>
          <Badge tone={sheet.score === null ? "neutral" : "info"}>
            {sheet.score === null
              ? "Belum dinilai"
              : `Nilai ${formatScore((sheet.score / 100) * totalPoints)}/${formatScore(totalPoints)}`}
          </Badge>
          <Badge tone={verified ? "success" : "warning"}>
            {verified ? "Terverifikasi" : "Menunggu verifikasi"}
          </Badge>
          {inQueue && (
            <Badge tone="warning">
              {sheet.grading_status === "queued"
                ? "Dalam antrean AI"
                : "Sedang dinilai AI…"}
            </Badge>
          )}
          {sheet.grading_status === "failed" && (
            <Badge tone="error">
              Gagal · {gradingErrorMessage(sheet.grading_error)}
            </Badge>
          )}
          {needsReview > 0 && <Badge tone="warning">{needsReview} jawaban perlu ditinjau</Badge>}
          <span className="ml-auto flex gap-2 text-xs">
            {!verified && sheet.grading_status === "graded" && (
              <Button
                variant="outline"
                onClick={() => void confirmAll()}
                disabled={confirming || inQueue}
                title="Tandai semua teks hasil OCR sudah Anda periksa dan benar"
              >
                {confirming ? "Mengonfirmasi…" : "Konfirmasi semua"}
              </Button>
            )}
            {!verified && sheet.has_file && (
              <Button
                variant="outline"
                onClick={() => void regrade()}
                disabled={regrading || inQueue}
              >
                {inQueue ? "Sedang dinilai…" : "Nilai ulang dengan AI"}
              </Button>
            )}
            <Button
              variant={verified ? "outline" : "primary"}
              onClick={toggleVerification}
              disabled={verifying || inQueue || (!verified && sheet.score === null)}
              title={
                !verified && sheet.score === null
                  ? "Lembar jawaban harus dinilai dulu"
                  : undefined
              }
            >
              {verified ? "Batalkan verifikasi" : "Verifikasi nilai"}
            </Button>
          </span>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
      </header>

      <div
        role="tablist"
        aria-label="Bagian penilaian"
        className="flex flex-wrap gap-2"
      >
        <TabButton active={tab === "sheet"} onClick={() => setTab("sheet")}>
          Lembar Jawaban
        </TabButton>
        {types.map((type) => (
          <TabButton
            key={type}
            active={tab === type}
            onClick={() => setTab(type)}
          >
            {questionTypeTabLabels[type]}
          </TabButton>
        ))}
      </div>

      {tab === "sheet" ? (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <PdfPanel sheet={sheet} />
            <AnswerCorrectionList sheet={sheet} />
          </div>
          <ScoreFooter
            label="Nilai akhir"
            value={
              sheet.score === null
                ? "Belum dinilai"
                : `${formatScore((sheet.score / 100) * totalPoints)}/${formatScore(totalPoints)}`
            }
            examId={sheet.exam_id}
          />
        </>
      ) : (
        <QuestionTypeReview
          sheetId={sheet.answer_sheet_id}
          examId={sheet.exam_id}
          type={tab}
          answers={sheet.answers.filter(
            (answer) => answer.question_type === tab,
          )}
          locked={verified}
          onUnsavedChange={(questionId, points) => {
            if (points === undefined) unsaved.current.delete(questionId);
            else unsaved.current.set(questionId, points);
          }}
        />
      )}
    </div>
  );
}

function PdfPanel({ sheet }: { sheet: AnswerSheetDetail }) {
  const fileUrl = `/api/answer-sheets/${sheet.answer_sheet_id}/file`;
  return (
    <section
      aria-label="PDF lembar jawaban"
      className="overflow-hidden rounded-2xl border lg:sticky lg:top-4"
      style={{
        backgroundColor: extendedColor.surface.default,
        borderColor: extendedColor.border.default,
      }}
    >
      <div
        className="flex items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ borderColor: extendedColor.border.default }}
      >
        <h2
          className="truncate font-inter-bold text-xs"
          style={{ color: extendedColor.text.primary }}
        >
          {sheet.original_filename ?? "Lembar jawaban"}
        </h2>
        {sheet.has_file && (
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 font-inter-regular text-[11px] underline-offset-2 hover:underline"
            style={{ color: extendedColor.action.primary }}
          >
            Buka di tab baru
          </a>
        )}
      </div>
      {sheet.has_file ? (
        <iframe
          title={`PDF lembar jawaban ${sheet.student_id}`}
          src={fileUrl}
          className="h-[75vh] w-full"
        />
      ) : (
        <p
          className="p-6 text-center font-inter-regular text-xs"
          style={{ color: extendedColor.text.secondary }}
        >
          PDF lembar jawaban belum diunggah.
        </p>
      )}
    </section>
  );
}
