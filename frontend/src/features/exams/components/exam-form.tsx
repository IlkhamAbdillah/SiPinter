"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/layout/Button";
import { apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import { errorMessage } from "../messages";
import { EXAM_CODE_PATTERN, suggestExamCode } from "../schemas/exam";
import { type Exam, type ExamInput, QUESTION_TYPES, type QuestionType, questionTypeLabels } from "../types/exam";
import { Alert, Code, FieldLabel, Hint, inputClass, inputStyle } from "./ui";

type Props =
  | { mode: "create"; exam?: undefined; onCancel?: () => void; onCreated?: () => void }
  | { mode: "edit"; exam: Exam; onCancel?: undefined; onCreated?: undefined };

/**
 * Create: name, code, date and question types; afterwards the answer-key template downloads.
 * Edit: the same fields for an existing exam.
 */
export function ExamForm({ mode, exam, onCancel, onCreated }: Props) {
  const router = useRouter();
  const [name, setName] = useState(exam?.exam_name ?? "");
  const [code, setCode] = useState(exam?.exam_code ?? "");
  // The code follows the name until the lecturer types their own.
  const [codeEdited, setCodeEdited] = useState(mode === "edit");
  const [date, setDate] = useState(exam?.exam_date ?? "");
  const [types, setTypes] = useState<QuestionType[]>(exam?.question_types ?? []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shownCode = codeEdited ? code : suggestExamCode(name);
  const codeValid = EXAM_CODE_PATTERN.test(shownCode);

  function toggleType(type: QuestionType) {
    setTypes((current) => (current.includes(type) ? current.filter((t) => t !== type) : [...current, type]));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (types.length === 0) {
      setError("Centang minimal satu format soal.");
      return;
    }
    if (!codeValid) {
      setError("Kode ujian harus 3–30 karakter huruf kecil dan angka, tanpa spasi atau garis bawah.");
      return;
    }
    const input: ExamInput = { exam_name: name, exam_date: date, exam_code: shownCode, question_types: types };
    setPending(true);
    setError(null);
    try {
      if (mode === "create") {
        const created = await apiClient.post<Exam>("/api/exams", input);
        // Start the answer-key template download, then show the new exam in the list.
        window.location.assign(`/api/exams/${created.exam_id}/answer-key/template`);
        setName("");
        setCode("");
        setCodeEdited(false);
        setDate("");
        setTypes([]);
        setPending(false);
        onCreated?.();
        router.refresh();
      } else {
        await apiClient.patch<Exam>(`/api/exams/${exam.exam_id}`, input);
        router.push(`/exams/${exam.exam_id}`);
        router.refresh();
      }
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
      <label className="block md:col-span-2">
        <FieldLabel>Judul ujian</FieldLabel>
        <input
          required
          maxLength={255}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={inputClass}
          style={inputStyle}
          placeholder="Contoh: UTS Rekayasa Data 2026"
        />
      </label>

      <label className="block">
        <FieldLabel>Kode ujian</FieldLabel>
        <input
          required
          maxLength={30}
          value={shownCode}
          onChange={(event) => {
            setCodeEdited(true);
            setCode(event.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""));
          }}
          className={`${inputClass} font-iosevka-charon-mono-bold`}
          style={inputStyle}
          placeholder="utsrekdat2026"
          aria-describedby="exam-code-hint"
        />
        <div id="exam-code-hint">
          <Hint>
            Huruf kecil dan angka saja. Nama file lembar jawaban:{" "}
            <Code>{shownCode || "kode"}_&lt;NIM&gt;.pdf</Code> atau <Code>{shownCode || "kode"}.zip</Code>
          </Hint>
        </div>
      </label>

      <label className="block">
        <FieldLabel>Tanggal ujian</FieldLabel>
        <input
          required
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className={inputClass}
          style={inputStyle}
        />
      </label>

      <fieldset className="md:col-span-2">
        <legend>
          <FieldLabel>Format soal</FieldLabel>
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {QUESTION_TYPES.map((type) => {
            const checked = types.includes(type);
            return (
              <label
                key={type}
                className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 font-inter-regular text-xs transition-colors"
                style={{
                  borderColor: checked ? extendedColor.action.primary : extendedColor.border.default,
                  backgroundColor: checked ? extendedColor.surface.subtle : extendedColor.surface.default,
                  color: extendedColor.text.primary,
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleType(type)}
                  style={{ accentColor: extendedColor.action.primary }}
                />
                {questionTypeLabels[type]}
              </label>
            );
          })}
        </div>
        <Hint>
          {mode === "create"
            ? "Menentukan template CSV kunci jawaban yang langsung terunduh setelah ujian dibuat."
            : "Tipe yang dihapus tidak boleh masih dipakai soal yang tersimpan."}
        </Hint>
      </fieldset>

      {error && (
        <div className="md:col-span-2">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      <div className="flex justify-end gap-2 text-xs md:col-span-2">
        {(mode === "edit" || onCancel) && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => (mode === "edit" ? router.push(`/exams/${exam.exam_id}`) : onCancel?.())}
          >
            Batal
          </Button>
        )}
        <Button variant="primary" size="sm" type="submit" disabled={pending}>
          {pending ? "Menyimpan..." : mode === "create" ? "Buat ujian" : "Simpan perubahan"}
        </Button>
      </div>
    </form>
  );
}
