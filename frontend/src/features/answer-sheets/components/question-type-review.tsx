"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  Button,
  buttonColors,
  buttonVariants,
} from "@/components/layout/Button";
import { errorMessage } from "@/features/exams/messages";
import { Alert, Card } from "@/features/exams/components/ui";
import {
  type QuestionType,
  type SheetAnswer,
  questionTypeTabLabels,
} from "@/features/exams/types/exam";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils/cn";
import { extendedColor } from "@/utils/extendedColor";
import { Check } from "lucide-react";
import { InfoTip } from "./info-tip";

export type UnsavedScore = { points: number | null; note: string };
export type UnsavedScoreHandler = (questionId: number, score: UnsavedScore | undefined) => void;

export function formatScore(score: number): string {
  return String(Number(score.toFixed(2)));
}

/** The lecturer's score wins over the pipeline's (both are fractions of the question's points). */
function effectiveScore(answer: SheetAnswer): number | null {
  return answer.lecturer_score ?? answer.score;
}

/** Grading of one question type: multiple choice as a table, short answer and essay one card per question. */
export function QuestionTypeReview({
  sheetId,
  examId,
  type,
  answers,
  locked,
  onUnsavedChange,
}: {
  sheetId: number;
  examId: number;
  type: QuestionType;
  answers: SheetAnswer[];
  locked: boolean;
  /** A typed score not saved yet (points, null = clear) with its note, or undefined once it matches what is saved. */
  onUnsavedChange?: UnsavedScoreHandler;
}) {
  if (type === "multiple_choice") {
    return (
      <MultipleChoiceReview examId={examId} answers={answers} />
    );
  }

  const earned = answers.reduce(
    (sum, answer) => sum + (effectiveScore(answer) ?? 0) * answer.points,
    0,
  );
  const total = answers.reduce((sum, answer) => sum + answer.points, 0);
  return (
    <div className="space-y-3">
      {locked && (
        <Alert tone="info">
          Lembar jawaban sudah diverifikasi. Batalkan verifikasi untuk mengubah
          nilai.
        </Alert>
      )}
      {answers.map((answer) => (
        // Remount after a save so the input starts from the saved score.
        <ScoredQuestion
          key={`${answer.question_id}-${answer.lecturer_scored_at ?? ""}-${answer.lecturer_score ?? ""}`}
          sheetId={sheetId}
          answer={answer}
          locked={locked}
          onUnsavedChange={onUnsavedChange}
        />
      ))}
      <ScoreFooter
        label={`Nilai ${questionTypeTabLabels[type]}`}
        value={`${formatScore(earned)}/${formatScore(total)}`}
        examId={examId}
      />
    </div>
  );
}

/** Row backgrounds, clearly apart: green = correct, red = wrong, grey = blank. */
const ROW_BACKGROUND = {
  correct: "#CDEFD9",
  wrong: "#F9D0CC",
  blank: "#E4E4E7",
} as const;

function MultipleChoiceReview({
  examId,
  answers,
}: {
  examId: number;
  answers: SheetAnswer[];
}) {
  const graded = answers.filter((answer) => effectiveScore(answer) !== null);
  const correct = graded.filter(
    (answer) => effectiveScore(answer) === 1,
  ).length;
  // In points out of the multiple-choice points, like the other tabs.
  const total = answers.reduce((sum, answer) => sum + answer.points, 0);
  const earned = answers.reduce(
    (sum, answer) => sum + (effectiveScore(answer) ?? 0) * answer.points,
    0,
  );
  const score =
    graded.length === 0
      ? `—/${formatScore(total)}`
      : `${formatScore(earned)}/${formatScore(total)}`;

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
              <tbody style={{ color: extendedColor.text.primary }}>
                {answers.map((answer) => {
                  const value = effectiveScore(answer);
                  const blank = answer.student_answer_text === null;
                  const color = blank
                    ? extendedColor.text.secondary
                    : value === null
                      ? extendedColor.text.primary
                      : value === 1
                        ? extendedColor.status.success
                        : extendedColor.status.error;
                  const background = blank
                    ? ROW_BACKGROUND.blank
                    : value === null
                      ? undefined
                      : value === 1
                        ? ROW_BACKGROUND.correct
                        : ROW_BACKGROUND.wrong;
                  return (
                    <tr
                      key={answer.question_id}
                      className="border-b last:border-b-0"
                      style={{
                        borderColor: extendedColor.border.default,
                        background,
                      }}
                    >
                      <td className="px-3 py-2 font-iosevka-charon-mono-bold">
                        {answer.question_number}
                      </td>
                      <td
                        className="px-3 py-2 font-iosevka-charon-mono-bold"
                        style={{ color }}
                      >
                        {answer.student_answer_text ?? "Kosong"}
                      </td>
                      <td className="px-3 py-2 font-iosevka-charon-mono-bold">
                        {answer.correct_answer ?? "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
            <StatCard label="Salah" value={String(graded.length - correct)} />
            <StatCard label="Benar" value={String(correct)} />
            <StatCard label="Skor" value={score} emphasis />
          </div>
        </div>
      </Card>
      <ScoreFooter label="Nilai Pilihan Ganda" value={score} examId={examId} />
    </div>
  );
}

function ScoredQuestion({
  sheetId,
  answer,
  locked,
  onUnsavedChange,
}: {
  sheetId: number;
  answer: SheetAnswer;
  locked: boolean;
  onUnsavedChange?: UnsavedScoreHandler;
}) {
  const router = useRouter();
  const lecturerPoints =
    answer.lecturer_score === null
      ? null
      : answer.lecturer_score * answer.points;
  const systemPoints =
    answer.score === null ? null : answer.score * answer.points;
  const initial = lecturerPoints ?? systemPoints;
  const [value, setValue] = useState(
    initial === null ? "" : formatScore(initial),
  );
  const [saving, setSaving] = useState(false);
  const initialText = initial === null ? "" : formatScore(initial);
  const savedNote = answer.lecturer_note ?? "";
  const [note, setNote] = useState(savedNote);
  const noteChanged = note.trim() !== savedNote.trim();

  // Tell the page about a typed but unsaved score, so verifying saves it too.
  useEffect(() => {
    if (!onUnsavedChange) return;
    const id = answer.question_id;
    onUnsavedChange(
      id,
      value === initialText && !noteChanged
        ? undefined
        : { points: value === "" ? null : Math.round(Number(value) * 100) / 100, note: note.trim() },
    );
    return () => onUnsavedChange(id, undefined);
  }, [value, initialText, note, noteChanged, answer.question_id, onUnsavedChange]);
  const [error, setError] = useState<string | null>(null);

  const inputId = `teacher-score-${answer.question_id}`;
  const similarity =
    answer.similarity === null ? null : Math.round(answer.similarity * 100);
  const confirmed =
    lecturerPoints !== null &&
    value !== "" &&
    Number(value) === Number(formatScore(lecturerPoints)) &&
    !noteChanged;
  const clearing = value === "" && lecturerPoints !== null;
  // The API requires a reason for every score the lecturer sets.
  const needsNote = value !== "" && note.trim() === "";

  function change(next: string) {
    if (
      next !== "" &&
      (!Number.isFinite(Number(next)) ||
        Number(next) < 0 ||
        Number(next) > answer.points)
    )
      return;
    setValue(next);
  }

  async function confirm() {
    setError(null);
    if (needsNote) {
      setError("Isi catatan alasan nilai sebelum menyimpan.");
      return;
    }
    setSaving(true);
    try {
      await apiClient.put(
        `/api/answer-sheets/${sheetId}/answers/${answer.question_id}/score`,
        {
          points: value === "" ? null : Math.round(Number(value) * 100) / 100,
          ...(value !== "" && { note: note.trim() }),
        },
      );
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setSaving(false);
    }
  }

  return (
    <Card className="p-4 sm:p-5">
      <h3
        className="whitespace-pre-wrap font-inter-bold text-xs leading-5"
        style={{ color: extendedColor.text.primary }}
      >
        No. {answer.question_number}. {answer.question_text}
      </h3>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <AnswerPanel
          title="Jawaban Mahasiswa"
          text={answer.student_answer_text ?? "Tidak ada jawaban terbaca."}
        />
        <AnswerPanel
          title="Kunci Jawaban"
          text={answer.correct_answer ?? "Belum ada kunci jawaban."}
        />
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
                className="mt-2 inline-flex flex-wrap items-center gap-1 font-inter-regular text-[11px]"
                style={{ color: extendedColor.text.secondary }}
              >
                Kemiripan Semantik
                {systemPoints !== null &&
                  ` · Estimasi skor sistem ${formatScore(systemPoints)}/${answer.points}`}
                {answer.grading_note && (
                  <InfoTip
                    label={`Alasan penilaian soal ${answer.question_number}`}
                    text={answer.grading_note}
                  />
                )}
              </p>
            </div>
            <strong
              className="font-inter-extra-bold text-lg"
              style={{ color: extendedColor.action.primary }}
            >
              {similarity === null ? "—" : `${similarity}%`}
            </strong>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full"
            style={{ backgroundColor: extendedColor.border.default }}
            role="progressbar"
            aria-label={`Kemiripan semantik soal ${answer.question_number}`}
            aria-valuenow={similarity ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${similarity ?? 0}%`,
                backgroundColor: extendedColor.action.primary,
              }}
            />
          </div>
          {similarity === null && (
            <p
              className="mt-2 font-inter-regular text-[11px]"
              style={{ color: extendedColor.text.secondary }}
            >
              Belum dianalisis oleh sistem.
            </p>
          )}
          {answer.grading_note && (
            <p
              className="mt-3 rounded-lg border px-3 py-2 font-inter-regular text-[11px] leading-4"
              style={{
                borderColor: extendedColor.border.default,
                backgroundColor: extendedColor.surface.default,
                color: extendedColor.text.primary,
              }}
            >
              <span className="font-inter-bold">Alasan AI: </span>
              {answer.grading_note}
            </p>
          )}
          <label
            htmlFor={`${inputId}-note`}
            className="mt-3 block font-inter-bold text-[11px]"
            style={{ color: extendedColor.text.primary }}
          >
            Catatan alasan nilai dosen{value !== "" && " (wajib)"}
          </label>
          <textarea
            id={`${inputId}-note`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={locked || saving}
            maxLength={1000}
            rows={2}
            placeholder="Contoh: konsep benar tetapi contoh kurang tepat"
            className="mt-1 w-full resize-y rounded-lg border px-3 py-2 font-inter-regular text-xs leading-5 outline-none disabled:opacity-60"
            style={{
              backgroundColor: extendedColor.surface.default,
              borderColor: needsNote ? extendedColor.status.error : extendedColor.border.default,
              color: extendedColor.text.primary,
            }}
          />
        </div>

        <div
          className="flex flex-col justify-between rounded-xl p-4"
          style={{
            backgroundColor: extendedColor.surface.accent,
            color: extendedColor.auth.ivory,
          }}
        >
          <label htmlFor={inputId} className="font-inter-bold text-[11px]">
            Keputusan Penilaian Dosen
          </label>
          <span className="mt-2 flex items-center justify-center gap-1">
            <input
              id={inputId}
              className="w-16 border-b border-white/70 bg-transparent text-center font-inter-bold text-xl text-white outline-none focus:border-white disabled:opacity-60"
              type="number"
              min={0}
              max={answer.points}
              step={0.01}
              inputMode="decimal"
              placeholder="—"
              value={value}
              disabled={locked || saving}
              onChange={(event) => change(event.target.value)}
            />
            <span className="font-inter-regular text-sm">/{answer.points}</span>
          </span>
          {/* text-xs wrapper: globals.css sets `button { font: inherit }`. */}
          <div className="mt-3 text-xs">
            {confirmed ? (
              <p className="flex items-center justify-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 font-inter-bold">
                <Check aria-hidden className="size-3.5" strokeWidth={3} />
                Nilai dosen tersimpan
              </p>
            ) : (
              <button
                type="button"
                onClick={confirm}
                disabled={
                  locked || saving || (value === "" && lecturerPoints === null) || needsNote
                }
                title={needsNote ? "Isi catatan alasan nilai dulu" : undefined}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 font-inter-bold shadow-sm transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
                style={{ color: extendedColor.surface.accent }}
              >
                <Check aria-hidden className="size-3.5" strokeWidth={3} />
                {saving
                  ? "Menyimpan…"
                  : clearing
                    ? "Pakai skor sistem"
                    : "Simpan nilai"}
              </button>
            )}
          </div>
        </div>
      </div>
      {error && (
        <div className="mt-2">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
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
        className="mt-1.5 whitespace-pre-wrap font-inter-regular text-[11px] leading-[1.55]"
        style={{ color: extendedColor.text.secondary }}
      >
        {text}
      </p>
    </section>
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

export function ScoreFooter({
  label,
  value,
  examId,
}: {
  label: string;
  value: string;
  examId: number;
}) {
  return (
    // Floating: stays at the bottom of the screen while the questions scroll.
    <div
      className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 shadow-lg"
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
          {value}
        </p>
      </div>
      <Link href={`/results/${examId}`} style={buttonColors.primary}>
        <Button variant="primary" size="sm">
          Lanjut ke Rekapitulasi
        </Button>
      </Link>
    </div>
  );
}
