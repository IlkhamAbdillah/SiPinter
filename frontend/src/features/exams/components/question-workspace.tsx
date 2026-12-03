"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/layout/Button";
import { apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import { errorMessage } from "../messages";
import { type Exam, QUESTION_TYPES, type Question, type QuestionType } from "../types/exam";
import { Alert, Badge, Card, Hint, inputClass, inputStyle, TabButton } from "./ui";

const sectionLabels: Record<QuestionType, string> = {
  multiple_choice: "Pilihan Ganda",
  short_answer: "Isian",
  essay: "Uraian",
};

/**
 * The exam's question paper (PDF) on the left and its questions with answer keys on the right,
 * one tab per question type. The lecturer can edit a question's text and answer key in place.
 */
export function QuestionWorkspace({ exam, questions }: { exam: Exam; questions: Question[] }) {
  const types = QUESTION_TYPES.filter((type) => questions.some((question) => question.question_type === type));
  const [tab, setTab] = useState<QuestionType | undefined>(types[0]);
  const shown = questions.filter((question) => question.question_type === tab);

  return (
    <div className="space-y-4">
      {types.length > 0 && (
        <div role="tablist" aria-label="Tipe soal" className="flex flex-wrap gap-2">
          {types.map((type) => (
            <TabButton key={type} active={tab === type} onClick={() => setTab(type)}>
              {sectionLabels[type]} ({questions.filter((question) => question.question_type === type).length})
            </TabButton>
          ))}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <QuestionPaperPanel exam={exam} />

        <section aria-label="Soal dan kunci jawaban" className="space-y-3">
          {exam.graded_count > 0 && (
            <Alert tone="warning">
              Sudah ada lembar jawaban yang dinilai. Mengubah soal atau kunci jawaban tidak menghitung ulang nilai yang sudah
              ada.
            </Alert>
          )}
          {questions.length === 0 ? (
            <Card>
              <p className="font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
                Belum ada soal. Unggah CSV kunci jawaban di halaman ujian (kartu nomor 2).
              </p>
            </Card>
          ) : (
            shown.map((question) => (
              // Remount after a save so the editor starts from the saved values.
              <QuestionCard
                key={`${question.question_id}-${question.question_text}-${question.answer_key?.correct_answer ?? ""}-${question.answer_key?.keywords ?? ""}`}
                examId={exam.exam_id}
                question={question}
              />
            ))
          )}
        </section>
      </div>
    </div>
  );
}

function QuestionPaperPanel({ exam }: { exam: Exam }) {
  const paperUrl = `/api/exams/${exam.exam_id}/question-paper`;
  return (
    <section
      aria-label="PDF soal"
      className="overflow-hidden rounded-2xl border lg:sticky lg:top-4"
      style={{ backgroundColor: extendedColor.surface.default, borderColor: extendedColor.border.default }}
    >
      <div
        className="flex items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{ borderColor: extendedColor.border.default }}
      >
        <h2 className="truncate font-inter-bold text-xs" style={{ color: extendedColor.text.primary }}>
          {exam.question_paper?.filename ?? "Soal ujian"}
        </h2>
        {exam.question_paper && (
          <a
            href={paperUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 font-inter-regular text-[11px] underline-offset-2 hover:underline"
            style={{ color: extendedColor.action.primary }}
          >
            Buka di tab baru
          </a>
        )}
      </div>
      {exam.question_paper ? (
        <iframe title={`PDF soal ${exam.exam_name}`} src={paperUrl} className="h-[75vh] w-full" />
      ) : (
        <p className="p-6 text-center font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
          PDF soal belum diunggah. Unggah di halaman ujian (kartu nomor 1).
        </p>
      )}
    </section>
  );
}

function QuestionCard({ examId, question }: { examId: number; question: Question }) {
  const router = useRouter();
  const key = question.answer_key;
  const isChoice = question.question_type === "multiple_choice";

  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(question.question_text);
  const [answer, setAnswer] = useState(key?.correct_answer ?? "");
  const [keywords, setKeywords] = useState(key?.keywords ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cancel() {
    setText(question.question_text);
    setAnswer(key?.correct_answer ?? "");
    setKeywords(key?.keywords ?? "");
    setError(null);
    setEditing(false);
  }

  async function save() {
    setError(null);
    if (text.trim() === "") {
      setError("Pertanyaan wajib diisi.");
      return;
    }
    if (isChoice && answer.trim() !== "" && !/^[A-Ea-e]$/.test(answer.trim())) {
      setError("Kunci pilihan ganda harus satu huruf A–E.");
      return;
    }
    if (answer.trim() === "" && key && !window.confirm("Kunci jawaban dikosongkan sehingga akan dihapus. Lanjutkan?")) {
      return;
    }
    setSaving(true);
    try {
      await apiClient.patch(`/api/exams/${examId}/questions/${question.question_id}`, {
        question_text: text,
        answer_key: answer.trim() === "" ? null : { correct_answer: answer, keywords: isChoice ? key?.keywords ?? null : keywords },
      });
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setSaving(false);
    }
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-iosevka-charon-mono-bold text-sm" style={{ color: extendedColor.action.primary }}>
          No. {question.question_number}
        </span>
        <Badge tone="neutral">Bobot {question.points}</Badge>
        {!editing && (
          <span className="ml-auto text-xs">
            <Button variant="outline" className="h-8" onClick={() => setEditing(true)}>
              Edit
            </Button>
          </span>
        )}
      </div>

      {editing ? (
        <div className="mt-3 space-y-3">
          <label className="block">
            <span className="font-inter-bold text-[11px]" style={{ color: extendedColor.text.primary }}>
              Pertanyaan
            </span>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={10000}
              rows={3}
              className={`${inputClass} resize-y text-xs leading-5`}
              style={inputStyle}
            />
          </label>
          <label className="block">
            <span className="font-inter-bold text-[11px]" style={{ color: extendedColor.text.primary }}>
              Kunci Jawaban
            </span>
            {isChoice ? (
              <select
                value={answer.toUpperCase()}
                onChange={(event) => setAnswer(event.target.value)}
                className={`${inputClass} w-24 text-xs`}
                style={inputStyle}
              >
                <option value="">—</option>
                {["A", "B", "C", "D", "E"].map((letter) => (
                  <option key={letter} value={letter}>
                    {letter}
                  </option>
                ))}
              </select>
            ) : (
              <textarea
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                maxLength={10000}
                rows={4}
                className={`${inputClass} resize-y text-xs leading-5`}
                style={inputStyle}
              />
            )}
          </label>
          {!isChoice && (
            <label className="block">
              <span className="font-inter-bold text-[11px]" style={{ color: extendedColor.text.primary }}>
                Kata kunci
              </span>
              <input
                value={keywords}
                onChange={(event) => setKeywords(event.target.value)}
                maxLength={2000}
                className={`${inputClass} text-xs`}
                style={inputStyle}
              />
              <Hint>Pisahkan dengan koma, mis. primary key, foreign key, relasi.</Hint>
            </label>
          )}
          {error && <Alert tone="error">{error}</Alert>}
          <div className="flex justify-end gap-2 text-xs">
            <Button variant="outline" onClick={cancel} disabled={saving}>
              Batal
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p
            className="mt-2 whitespace-pre-wrap font-inter-bold text-sm leading-6"
            style={{ color: extendedColor.text.primary }}
          >
            {question.question_text}
          </p>
          <AnswerKeyView answerKey={key} isChoice={isChoice} />
        </>
      )}
    </Card>
  );
}

function AnswerKeyView({ answerKey, isChoice }: { answerKey: Question["answer_key"]; isChoice: boolean }) {
  return (
    <div
      className="mt-3 rounded-xl border p-3"
      style={{
        backgroundColor: answerKey ? extendedColor.status["success-surface"] : extendedColor.status["warning-surface"],
        borderColor: extendedColor.border.default,
      }}
    >
      <p
        className="font-inter-bold text-[11px]"
        style={{ color: answerKey ? extendedColor.status.success : extendedColor.status.warning }}
      >
        Kunci Jawaban
      </p>
      {answerKey ? (
        <p
          className={`mt-1 whitespace-pre-wrap leading-5 ${isChoice ? "font-iosevka-charon-mono-bold text-base" : "font-inter-regular text-xs"}`}
          style={{ color: extendedColor.text.primary }}
        >
          {answerKey.correct_answer}
        </p>
      ) : (
        <p className="mt-1 font-inter-regular text-xs" style={{ color: extendedColor.status.warning }}>
          Belum ada kunci jawaban.
        </p>
      )}
      {answerKey?.keywords && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="font-inter-bold text-[11px]" style={{ color: extendedColor.text.secondary }}>
            Kata kunci:
          </span>
          {answerKey.keywords
            .split(",")
            .map((keyword) => keyword.trim())
            .filter(Boolean)
            .map((keyword, index) => (
              <Badge key={`${keyword}-${index}`} tone="neutral">
                {keyword}
              </Badge>
            ))}
        </div>
      )}
    </div>
  );
}
