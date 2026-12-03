"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { TabButton } from "@/features/exams/components/ui";

import { Button } from "@/components/layout/Button";
import { errorMessage } from "@/features/exams/messages";
import { Alert, Badge, formatDateTime, inputClass, inputStyle } from "@/features/exams/components/ui";
import { type AnswerSheetDetail, type SheetAnswer, questionTypeTabLabels } from "@/features/exams/types/exam";
import { apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";

/** Longest answer text the API accepts. */
const MAX_ANSWER_TEXT = 10_000;

/** Every question with the student's OCR answer, which the lecturer can correct. */
export function AnswerCorrectionList({ sheet }: { sheet: AnswerSheetDetail }) {
  const verified = sheet.verification_status === "verified";
  const [onlyReview, setOnlyReview] = useState(false);
  const reviewCount = sheet.answers.filter((answer) => answer.needs_review).length;
  const shown = onlyReview ? sheet.answers.filter((answer) => answer.needs_review) : sheet.answers;
  return (
    <section aria-label="Soal dan jawaban mahasiswa" className="space-y-3">
      {verified && (
        <Alert tone="info">Lembar jawaban sudah diverifikasi. Batalkan verifikasi untuk mengoreksi hasil OCR.</Alert>
      )}
      {sheet.answers.length > 0 && (
        <div role="tablist" aria-label="Saring jawaban" className="flex flex-wrap gap-2">
          <TabButton active={!onlyReview} onClick={() => setOnlyReview(false)}>
            Semua ({sheet.answers.length})
          </TabButton>
          <TabButton active={onlyReview} onClick={() => setOnlyReview(true)}>
            Perlu ditinjau ({reviewCount})
          </TabButton>
        </div>
      )}
      {onlyReview && reviewCount === 0 && (
        <Alert tone="success">Tidak ada jawaban yang perlu ditinjau.</Alert>
      )}
      {sheet.answers.length === 0 ? (
        <Alert tone="warning">Ujian ini belum punya soal. Unggah CSV kunci jawaban di halaman ujian.</Alert>
      ) : (
        shown.map((answer) => (
          // Remount after a save so the editor starts from the saved text.
          <AnswerEditor
            key={`${answer.question_id}-${answer.corrected_at ?? ""}`}
            sheetId={sheet.answer_sheet_id}
            sheetGraded={sheet.score !== null}
            answer={answer}
            disabled={verified}
          />
        ))
      )}
    </section>
  );
}

function AnswerEditor({
  sheetId,
  sheetGraded,
  answer,
  disabled,
}: {
  sheetId: number;
  sheetGraded: boolean;
  answer: SheetAnswer;
  disabled: boolean;
}) {
  const router = useRouter();
  const saved = answer.student_answer_text ?? "";
  const [text, setText] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = text.trim() !== saved.trim();
  const problem =
    text.trim() === ""
      ? "Teks jawaban tidak boleh kosong. Untuk soal yang tidak dijawab, beri nilai 0 di tab tipe soalnya."
      : text.length > MAX_ANSWER_TEXT
        ? `Teks jawaban maksimal ${MAX_ANSWER_TEXT.toLocaleString("id-ID")} karakter.`
        : null;
  const fieldId = `answer-${answer.question_id}`;

  async function save() {
    if (problem) {
      setError(problem);
      return;
    }
    if (
      sheetGraded &&
      !window.confirm(
        "Pilihan ganda dan isian yang sama persis dengan kunci langsung dinilai ulang. Jawaban lain dinilai ulang oleh AI dari teks koreksi Anda (tanpa membaca PDF lagi); bila AI belum aktif, beri nilai dosen. Simpan koreksi?",
      )
    ) {
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await apiClient.put(`/api/answer-sheets/${sheetId}/answers/${answer.question_id}`, { student_answer_text: text });
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setSaving(false);
    }
  }

  return (
    <article
      className="rounded-2xl border p-4"
      style={{ backgroundColor: extendedColor.surface.default, borderColor: extendedColor.border.default }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-iosevka-charon-mono-bold text-xs" style={{ color: extendedColor.action.primary }}>
          No. {answer.question_number}
        </span>
        <Badge tone="info">{questionTypeTabLabels[answer.question_type]}</Badge>
        <Badge tone="neutral">Bobot {answer.points}</Badge>
        {answer.corrected_at && (
          <Badge tone="warning">Dikoreksi dosen · {formatDateTime(answer.corrected_at)}</Badge>
        )}
        {answer.ocr_confidence !== null && !answer.corrected_at && (
          <Badge tone={answer.ocr_confidence < 0.7 ? "warning" : "success"}>
            Keyakinan OCR {Math.round(answer.ocr_confidence * 100)}%
          </Badge>
        )}
        {answer.needs_review && (
          <Badge tone="error">
            Perlu ditinjau{answer.student_answer_text === null ? " · tidak terbaca" : ""}
          </Badge>
        )}
        {answer.confirmed_at && !answer.corrected_at && <Badge tone="success">Dikonfirmasi</Badge>}
      </div>
      <p className="mt-2 whitespace-pre-wrap font-inter-bold text-xs leading-5" style={{ color: extendedColor.text.primary }}>
        {answer.question_text}
      </p>

      <label htmlFor={fieldId} className="mt-3 block font-inter-bold text-[11px]" style={{ color: extendedColor.text.secondary }}>
        Jawaban mahasiswa (hasil OCR)
      </label>
      <textarea
        id={fieldId}
        value={text}
        onChange={(event) => setText(event.target.value)}
        disabled={disabled || saving}
        maxLength={MAX_ANSWER_TEXT}
        rows={answer.question_type === "multiple_choice" ? 1 : 4}
        placeholder="Tidak ada jawaban terbaca"
        className={`${inputClass} resize-y text-xs leading-5 disabled:opacity-70`}
        style={inputStyle}
      />

      {answer.original_answer_text !== null && (
        <p className="mt-1 font-inter-regular text-[11px] leading-4" style={{ color: extendedColor.text.secondary }}>
          Hasil OCR awal: <span className="whitespace-pre-wrap">{answer.original_answer_text || "(kosong)"}</span>
        </p>
      )}
      {error && (
        <div className="mt-2">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {!disabled && changed && problem && !error && (
        <p className="mt-1 font-inter-regular text-[11px]" style={{ color: extendedColor.status.error }}>
          {problem}
        </p>
      )}
      {!disabled && changed && (
        <div className="mt-2 flex justify-end gap-2 text-xs">
          <Button variant="outline" onClick={() => setText(saved)} disabled={saving}>
            Batal
          </Button>
          <Button onClick={save} disabled={saving || problem !== null}>
            {saving ? "Menyimpan..." : "Simpan koreksi"}
          </Button>
        </div>
      )}
    </article>
  );
}
