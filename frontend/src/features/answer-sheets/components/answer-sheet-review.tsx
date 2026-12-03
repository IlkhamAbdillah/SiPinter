"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/layout/Button";
import { errorMessage } from "@/features/exams/messages";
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
import { formatScore, QuestionTypeReview, ScoreFooter } from "./question-type-review";

type ReviewTab = "sheet" | QuestionType;

/** Review of one student's answer sheet: the scanned PDF beside the OCR answers, and the grading per question type. */
export function AnswerSheetReview({ sheet, sheets }: { sheet: AnswerSheetDetail; sheets: AnswerSheet[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<ReviewTab>("sheet");
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

<<<<<<< HEAD
function TabButton({
  active,
  children,
  onClick,
  className,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`min-w-24 rounded-lg px-4 py-2 font-inter-bold text-xs transition-colors ${active ? "" : "hover:bg-[var(--tab-hover-bg)]"} ${className ?? ""}`}
      style={{
        "--tab-hover-bg": extendedColor.status["warning-surface"],
        color: active
          ? extendedColor.action.primary
          : extendedColor.text.secondary,
        backgroundColor: active
          ? extendedColor.status["warning-surface"]
          : "transparent",
      } as React.CSSProperties}
    >
      {children}
    </button>
  );
}
=======
  const types = QUESTION_TYPES.filter((type) => sheet.answers.some((answer) => answer.question_type === type));
  const verified = sheet.verification_status === "verified";
>>>>>>> 7670b92617dd624afc4f4058cb58a5131067031d

  async function toggleVerification() {
    setError(null);
    setVerifying(true);
    try {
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

  return (
<<<<<<< HEAD
    <Card className="p-4 sm:p-5">
      <h3
        className="font-inter-bold text-xs leading-5"
        style={{ color: extendedColor.text.primary }}
      >
        No. {questionNumber}. Jelaskan manfaat penggunaan OCR dalam proses
        koreksi ujian!
      </h3>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <AnswerPanel title="Jawaban Mahasiswa" text={placeholderAnswer} />
        <AnswerPanel title="Kunci Jawaban" text={placeholderAnswer} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px]">
        <div
          className="rounded-xl p-4"
          style={{ backgroundColor: extendedColor.surface.subtle }}
        >
          <div className="flex items-end justify-between gap-3">
            <div>
              <p
                className="font-inter-bold text-xs"
                style={{ color: extendedColor.text.primary }}
              >
                Analisis NLP
              </p>
              <p
                className="mt-2 font-inter-regular text-[11px]"
                style={{ color: extendedColor.text.secondary }}
              >
                Kemiripan Semantik
              </p>
            </div>
            <strong
              className="font-inter-extra-bold text-lg"
              style={{ color: extendedColor.action.primary }}
            >
              {similarityScore}%
            </strong>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full"
            style={{ backgroundColor: extendedColor.border.default }}
            role="progressbar"
            aria-label={`Kemiripan semantik soal ${questionNumber}`}
            aria-valuenow={similarityScore}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full"
              style={{
                width: progressWidth,
                backgroundColor: extendedColor.action.primary,
              }}
            />
          </div>
        </div>

        <div
          className="flex flex-col justify-between rounded-xl p-4"
          style={{
            backgroundColor: extendedColor.surface.accent,
            color: extendedColor.auth.ivory,
          }}
        >
          <label
            htmlFor={`teacher-score-${questionNumber}`}
            className="font-inter-bold text-[11px]"
          >
            Keputusan Penilaian Dosen
          </label>
          <span className="mt-2 flex items-center justify-center gap-1">
            <input
              id={`teacher-score-${questionNumber}`}
              aria-label={`Keputusan nilai dosen soal ${questionNumber}`}
              className="w-16 border-b border-white/70 bg-transparent text-center font-inter-bold text-xl text-white outline-none focus:border-white"
              type="number"
              min={0}
              max={maxScore}
              step={1}
              inputMode="numeric"
              placeholder="—"
              value={score}
              onChange={(event) => {
                setConfirmed(false);
                onScoreChange(event.target.value);
              }}
            />
            <span className="font-inter-regular text-sm">/{maxScore}</span>
          </span>
          <button
            type="button"
            onClick={() => setConfirmed(true)}
            disabled={score === ""}
            className="mt-2 self-end font-inter-regular text-[10px] text-white/75 underline decoration-white/40 underline-offset-2 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {confirmed ? "Terkonfirmasi" : "Konfirmasi"}
          </button>
        </div>
      </div>
    </Card>
  );
}

function AnswerPanel({ title, text }: { title: string; text: string }) {
  return (
    <section
      className="rounded-xl border p-3"
      style={{
        backgroundColor: extendedColor.surface.subtle,
        borderColor: extendedColor.border.default,
      }}
    >
      <h4
        className="font-inter-bold text-[11px]"
        style={{ color: extendedColor.text.primary }}
      >
        {title}
      </h4>
      <p
        className="mt-1.5 font-inter-regular text-[11px] leading-[1.55]"
        style={{ color: extendedColor.text.secondary }}
      >
        {text}
      </p>
    </section>
  );
}

export function AnswerSheetReview({ sheetId }: { sheetId: string }) {
  const [tab, setTab] = useState<ReviewTab>("multiple-choice");
  const [scores, setScores] = useState<Record<number, string>>({
    1: "",
    2: "16",
  });

  const essayTotal = useMemo(
    () =>
      essayQuestions.reduce(
        (sum, question) => sum + (Number(scores[question.id]) || 0),
        0,
      ),
    [scores],
  );

  const updateScore = (questionId: number, value: string) => {
    if (
      value !== "" &&
      (!Number.isFinite(Number(value)) ||
        Number(value) < 0 ||
        Number(value) > 20)
    )
      return;
    setScores((previous) => ({ ...previous, [questionId]: value }));
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header>
        <h1
          className="font-inter-bold text-4xl"
          style={{ color: extendedColor.text.primary }}
        >
          Penilaian
        </h1>
        <p
          className="mt-1 max-w-4xl font-inter-regular text-xs leading-5"
          style={{ color: extendedColor.text.secondary }}
        >
          Pilihan ganda dicocokkan secara eksak dengan kunci jawaban
          (benar/salah mutlak). Esai dianalisis menggunakan NLP untuk kemiripan
          semantik &amp; kata kunci, menghasilkan estimasi skor. Dosen dapat
          mengoreksi skor esai sebelum finalisasi.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label
            htmlFor="student"
            className="font-inter-bold text-[11px]"
            style={{ color: extendedColor.text.primary }}
          >
=======
    <div className="mx-auto max-w-7xl space-y-4">
      <Link
        href={`/exams/${sheet.exam_id}`}
        className="font-inter-regular text-xs"
        style={{ color: extendedColor.action.primary }}
      >
        ← Kembali ke {sheet.exam_name}
      </Link>

      <header className="space-y-3">
        <div>
          <h1 className="font-inter-regular text-2xl" style={{ color: extendedColor.text.primary }}>
            Penilaian
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="student" className="font-inter-bold text-[11px]" style={{ color: extendedColor.text.primary }}>
>>>>>>> 7670b92617dd624afc4f4058cb58a5131067031d
            Mahasiswa:
          </label>
          <select
            id="student"
            value={sheet.answer_sheet_id}
            onChange={(event) => router.push(`/answer-sheets/${event.target.value}`)}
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
              <option key={option.answer_sheet_id} value={option.answer_sheet_id}>
                {option.student_id} - {option.student_name}
              </option>
            ))}
          </select>
          <Badge tone={sheet.score === null ? "neutral" : "info"}>
            {sheet.score === null ? "Belum dinilai" : `Nilai ${formatScore(sheet.score)}/100`}
          </Badge>
          <Badge tone={verified ? "success" : "warning"}>{verified ? "Terverifikasi" : "Menunggu verifikasi"}</Badge>
          <span className="ml-auto text-xs">
            <Button
              variant={verified ? "outline" : "primary"}
              onClick={toggleVerification}
              disabled={verifying || (!verified && sheet.score === null)}
              title={!verified && sheet.score === null ? "Lembar jawaban harus dinilai dulu" : undefined}
            >
              {verified ? "Batalkan verifikasi" : "Verifikasi nilai"}
            </Button>
          </span>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
      </header>

<<<<<<< HEAD
      <div
        role="tablist"
        aria-label="Jenis soal"
        className="flex gap-2 font-iosevka-charon-mono-bold"
      >
        <TabButton
          active={tab === "multiple-choice"}
          onClick={() => setTab("multiple-choice")}
          className="hover:cursor-pointer"
        >
          Pilihan Ganda
        </TabButton>
        <TabButton active={tab === "essay"} onClick={() => setTab("essay")}>
          Essay
=======
      <div role="tablist" aria-label="Bagian penilaian" className="flex flex-wrap gap-2">
        <TabButton active={tab === "sheet"} onClick={() => setTab("sheet")}>
          Lembar Jawaban
>>>>>>> 7670b92617dd624afc4f4058cb58a5131067031d
        </TabButton>
        {types.map((type) => (
          <TabButton key={type} active={tab === type} onClick={() => setTab(type)}>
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
            value={sheet.score === null ? "Belum dinilai" : `${formatScore(sheet.score)}/100`}
            examId={sheet.exam_id}
          />
        </>
      ) : (
        <QuestionTypeReview
          sheetId={sheet.answer_sheet_id}
          examId={sheet.exam_id}
          type={tab}
          answers={sheet.answers.filter((answer) => answer.question_type === tab)}
          typeScore={sheet.type_scores[tab] ?? null}
          locked={verified}
        />
      )}
    </div>
  );
}

function PdfPanel({ sheet }: { sheet: AnswerSheetDetail }) {
  const fileUrl = `/api/answer-sheets/${sheet.answer_sheet_id}/file`;
  return (
<<<<<<< HEAD
    <div className="space-y-3">
      <Card>
        <h2
          className="font-inter-bold text-sm"
          style={{ color: extendedColor.text.primary }}
        >
          Hasil Koreksi
        </h2>
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(180px,0.8fr)]">
          <div
            className="min-h-72 overflow-x-auto rounded-xl border p-4"
            style={{ borderColor: extendedColor.border.default }}
          >
            <table className="w-full min-w-[420px] font-inter-regular text-xs">
              <thead style={{ color: extendedColor.text.secondary }}>
                <tr
                  className="border-b"
                  style={{ borderColor: extendedColor.border.default }}
                >
                  <th scope="col" className="px-3 py-2 text-left">
                    Nomor
                  </th>
                  <th scope="col" className="px-3 py-2 text-left">
                    Jawaban Mahasiswa
                  </th>
                  <th scope="col" className="px-3 py-2 text-left">
                    Kunci Jawaban
                  </th>
                </tr>
              </thead>
              <tbody style={{ color: extendedColor.text.secondary }}>
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center">
                    Data jawaban akan ditampilkan setelah tersedia dari API.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
            <StatCard label="Salah" value="3" />
            <StatCard label="Benar" value="17" />
            <StatCard label="Skor" value="85" emphasis />
          </div>
        </div>
      </Card>
      <ScoreFooter
        label="Pilihan Ganda"
        score={85}
        suffix="/100"
        href="/results"
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className="flex min-h-20 flex-col justify-center rounded-xl border p-3"
      style={{
        backgroundColor: emphasis
          ? extendedColor.surface.subtle
          : extendedColor.surface.default,
        borderColor: extendedColor.border.default,
      }}
    >
      <p
        className="font-inter-bold text-sm"
        style={{ color: extendedColor.text.primary }}
      >
        {label}
      </p>
      <p
        className="mt-1 text-center font-inter-regular text-xl"
        style={{ color: extendedColor.text.primary }}
      >
        {value}
      </p>
    </div>
  );
}

function ScoreFooter({
  label,
  score,
  suffix = "/40",
  href,
}: {
  label: string;
  score: number;
  suffix?: string;
  href: string;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
      style={{
        backgroundColor: extendedColor.surface.default,
        borderColor: extendedColor.border.default,
      }}
    >
      <div>
        <p
          className="font-inter-regular text-[11px]"
          style={{ color: extendedColor.text.secondary }}
        >
          {label}
        </p>
        <p
          className="font-inter-extra-bold text-lg"
          style={{ color: extendedColor.action.primary }}
        >
          {score}
          {suffix}
        </p>
=======
    <section
      aria-label="PDF lembar jawaban"
      className="overflow-hidden rounded-2xl border lg:sticky lg:top-4"
      style={{ backgroundColor: extendedColor.surface.default, borderColor: extendedColor.border.default }}
    >
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5" style={{ borderColor: extendedColor.border.default }}>
        <h2 className="truncate font-inter-bold text-xs" style={{ color: extendedColor.text.primary }}>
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
>>>>>>> 7670b92617dd624afc4f4058cb58a5131067031d
      </div>
      {sheet.has_file ? (
        <iframe title={`PDF lembar jawaban ${sheet.student_id}`} src={fileUrl} className="h-[75vh] w-full" />
      ) : (
        <p className="p-6 text-center font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
          PDF lembar jawaban belum diunggah.
        </p>
      )}
    </section>
  );
}
