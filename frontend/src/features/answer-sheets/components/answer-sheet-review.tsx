"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

import { Button } from "@/components/layout/Button";
import { Card } from "@/features/exams/components/ui";
import { extendedColor } from "@/utils/extendedColor";

type ReviewTab = "multiple-choice" | "essay";

const essayQuestions = [
  { id: 1, maxScore: 20, semanticSimilarity: 82 },
  { id: 2, maxScore: 20, semanticSimilarity: 82 },
];

const placeholderAnswer =
  "OCR mempermudah proses ekstraksi teks dari dokumen hasil ujian sehingga dosen tidak perlu mengetik ulang jawaban. OCR juga mengurangi kesalahan input manual dan memungkinkan integrasi dengan sistem penilaian otomatis.";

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

function EssayQuestion({
  questionNumber,
  score,
  maxScore,
  similarityScore,
  onScoreChange,
}: {
  questionNumber: number;
  score: string;
  maxScore: number;
  similarityScore: number;
  onScoreChange: (value: string) => void;
}) {
  const progressWidth = `${similarityScore}%`;
  const [confirmed, setConfirmed] = useState(false);

  return (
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
            Mahasiswa:
          </label>
          <select
            id="student"
            defaultValue="245678"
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
            <option value="245678">245678 - Budi Susanti</option>
            <option value={sheetId}>Lembar jawaban {sheetId}</option>
          </select>
        </div>
      </header>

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
        </TabButton>
      </div>

      {tab === "multiple-choice" ? (
        <MultipleChoiceReview />
      ) : (
        <div className="space-y-3">
          {essayQuestions.map((question) => (
            <EssayQuestion
              key={question.id}
              questionNumber={question.id}
              maxScore={question.maxScore}
              similarityScore={question.semanticSimilarity}
              score={scores[question.id] ?? ""}
              onScoreChange={(value) => updateScore(question.id, value)}
            />
          ))}
          <ScoreFooter label="Nilai Essay" score={essayTotal} href="/results" />
        </div>
      )}
    </div>
  );
}

function MultipleChoiceReview() {
  return (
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
      </div>
      <Link href={href}>
        <Button size="sm" className="rounded-lg text-[11px]">
          <span aria-hidden="true">→</span> Lanjut ke Rekapitulasi
        </Button>
      </Link>
    </div>
  );
}
