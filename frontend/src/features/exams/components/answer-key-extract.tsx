"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/layout/Button";
import { ApiError, apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";

import { errorMessage, rowErrorMessages } from "../messages";
import { type AnswerKeyImport, type Exam, questionTypeCsvNames, questionTypeLabels } from "../types/exam";
import { Alert, Hint } from "./ui";

type Row = { nomor: string; tipe: string; pertanyaan: string; kunci_jawaban: string; bobot: string; kata_kunci: string };
type Preview = { rows: Row[]; pages_read: number; skipped_types: number[] };
type RowError = { row: number; column?: string; code: string; message: string };

const cell =
  "w-full rounded-md border px-2 py-1 font-inter-regular text-[11px] leading-4 outline-none focus:ring-2";

/**
 * Reads the uploaded question paper with the active AI provider and shows the questions it found
 * as an editable table. Nothing is saved until the lecturer checks the rows and saves them.
 */
export function AnswerKeyExtract({ exam, onImported }: { exam: Exam; onImported: (result: AnswerKeyImport) => void }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<"extract" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);

  async function extract() {
    setError(null);
    setRowErrors([]);
    setBusy("extract");
    try {
      const result = await apiClient.post<Preview>(`/api/exams/${exam.exam_id}/answer-key/extract`);
      setPreview(result);
      setRows(result.rows);
      if (result.rows.length === 0) setError("AI tidak menemukan soal di PDF ini. Isi kunci jawaban lewat CSV.");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (exam.question_count > 0 && !window.confirm("Soal dan kunci jawaban yang sudah ada akan diganti. Lanjutkan?")) return;
    setError(null);
    setRowErrors([]);
    setBusy("save");
    try {
      const result = await apiClient.post<AnswerKeyImport>(`/api/exams/${exam.exam_id}/answer-key/rows`, { rows });
      setPreview(null);
      setRows([]);
      onImported(result);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      if (caught instanceof ApiError && caught.code === "INVALID_ANSWER_KEY") {
        setRowErrors((caught.details as { errors?: RowError[] } | undefined)?.errors ?? []);
      }
    } finally {
      setBusy(null);
    }
  }

  const update = (index: number, key: keyof Row, value: string) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  const errorsOf = (index: number) => rowErrors.filter((rowError) => rowError.row === index + 1);
  const inputStyle = { borderColor: extendedColor.border.default, backgroundColor: extendedColor.surface.default };

  if (!exam.question_paper) {
    return <Hint>Unggah PDF soal (kartu 1) untuk mengisi soal dan kunci jawaban otomatis dengan AI.</Hint>;
  }

  return (
    <div className="space-y-2">
      {!preview && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Button variant="outline" onClick={() => void extract()} disabled={busy !== null}>
            {busy === "extract" ? "AI sedang membaca PDF soal…" : "Ekstrak soal dari PDF (AI)"}
          </Button>
          <Hint>Hasilnya ditampilkan dulu untuk diperiksa; belum disimpan.</Hint>
        </div>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      {preview && rows.length > 0 && (
        <div className="space-y-2 rounded-xl border p-3" style={{ borderColor: extendedColor.border.default }}>
          <p className="font-inter-regular text-[11px]" style={{ color: extendedColor.text.secondary }}>
            {rows.length} soal dari {preview.pages_read} halaman. Periksa pertanyaan, lengkapi kunci jawaban yang kosong,
            lalu simpan.
            {preview.skipped_types.length > 0 &&
              ` Soal no. ${preview.skipped_types.join(", ")} dilewati karena tipenya tidak dicentang untuk ujian ini.`}
          </p>
          <div className="max-h-[28rem] space-y-2 overflow-auto">
            {rows.map((row, index) => (
              <div
                key={index}
                className="grid gap-2 rounded-lg border p-2 sm:grid-cols-[56px_110px_minmax(0,1fr)_minmax(0,1fr)_64px_28px]"
                style={{ borderColor: errorsOf(index).length ? extendedColor.status.error : extendedColor.border.default }}
              >
                <input aria-label="Nomor" value={row.nomor} onChange={(e) => update(index, "nomor", e.target.value)} className={cell} style={inputStyle} />
                <select aria-label="Tipe" value={row.tipe} onChange={(e) => update(index, "tipe", e.target.value)} className={cell} style={inputStyle}>
                  {exam.question_types.map((type) => (
                    <option key={type} value={questionTypeCsvNames[type]}>
                      {questionTypeLabels[type]}
                    </option>
                  ))}
                </select>
                <textarea aria-label="Pertanyaan" rows={3} value={row.pertanyaan} onChange={(e) => update(index, "pertanyaan", e.target.value)} className={cell} style={inputStyle} />
                <textarea aria-label="Kunci jawaban" rows={3} placeholder="Kunci jawaban" value={row.kunci_jawaban} onChange={(e) => update(index, "kunci_jawaban", e.target.value)} className={cell} style={{ ...inputStyle, borderColor: row.kunci_jawaban.trim() ? inputStyle.borderColor : extendedColor.status.warning }} />
                <input aria-label="Bobot" value={row.bobot} onChange={(e) => update(index, "bobot", e.target.value)} className={cell} style={inputStyle} />
                <button
                  type="button"
                  aria-label={`Hapus soal ${row.nomor}`}
                  onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
                  className="rounded-md text-base leading-none"
                  style={{ color: extendedColor.text.secondary }}
                >
                  ×
                </button>
                {errorsOf(index).length > 0 && (
                  <p className="font-inter-regular text-[11px] sm:col-span-6" style={{ color: extendedColor.status.error }}>
                    {errorsOf(index)
                      .map((rowError) => rowErrorMessages[rowError.code] ?? rowError.message)
                      .join("; ")}
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 text-xs">
            <Button
              variant="outline"
              onClick={() => {
                setPreview(null);
                setRows([]);
                setRowErrors([]);
                setError(null);
              }}
              disabled={busy !== null}
            >
              Batal
            </Button>
            <Button onClick={() => void save()} disabled={busy !== null || rows.length === 0}>
              {busy === "save" ? "Menyimpan…" : "Simpan soal & kunci jawaban"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
