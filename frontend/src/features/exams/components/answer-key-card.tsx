"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, apiUpload } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import { errorMessage, rowErrorMessages } from "../messages";
import {
  type AnswerKeyImport,
  type Exam,
  QUESTION_TYPES,
  questionTypeCsvNames,
  questionTypeLabels,
} from "../types/exam";
import { FileDrop } from "./file-drop";
import { Alert, Card, CardHeading, Code } from "./ui";

type RowError = { row: number; column?: string; code: string; message: string };

const EXAMPLES: Record<string, string> = {
  multiple_choice: "1;pilgan;Apa kepanjangan ETL?;B;1;",
  short_answer:
    "2;isian;Bahasa query basis data relasional?;SQL;2;sql, structured query language",
  essay:
    "3;uraian;Jelaskan perbedaan data warehouse dan data lake.;Data warehouse menyimpan ...;10;skema, terstruktur",
};

export function AnswerKeyCard({ exam }: { exam: Exam }) {
  const router = useRouter();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);
  const [imported, setImported] = useState<AnswerKeyImport | null>(null);
  const graded = exam.graded_count > 0;
  const templateUrl = `/api/exams/${exam.exam_id}/answer-key/template`;

  async function upload(file: File) {
    setError(null);
    setRowErrors([]);
    setImported(null);
    if (!/\.(csv|txt)$/i.test(file.name)) {
      setError(
        "Kunci jawaban harus berupa file CSV. Di Excel pilih Simpan Sebagai → CSV UTF-8.",
      );
      return;
    }
    if (
      exam.question_count > 0 &&
      !window.confirm(
        "Soal dan kunci jawaban yang sudah ada akan diganti. Lanjutkan?",
      )
    ) {
      return;
    }
    setProgress(0);
    try {
      setImported(
        await apiUpload<AnswerKeyImport>(
          `/api/exams/${exam.exam_id}/answer-key`,
          file,
          { onProgress: setProgress },
        ),
      );
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      if (caught instanceof ApiError && caught.code === "INVALID_ANSWER_KEY") {
        setRowErrors(
          (caught.details as { errors?: RowError[] } | undefined)?.errors ?? [],
        );
      }
      if (caught instanceof ApiError && caught.code === "INVALID_CSV_HEADER") {
        const missing =
          (caught.details as { missing?: string[] } | undefined)?.missing ?? [];
        if (missing.length > 0)
          setError(
            `${errorMessage(caught)} Kolom yang tidak ada: ${missing.join(", ")}.`,
          );
      }
    } finally {
      setProgress(null);
    }
  }

  return (
    <Card labelledBy="answer-key-heading" className="flex flex-col gap-4">
      <CardHeading
        id="answer-key-heading"
        title="2. Kunci jawaban (CSV)"
        description="Isi template lalu unggah. Soal dan kunci jawaban langsung tersimpan ke ujian ini."
      />

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={templateUrl}
          className="inline-flex h-8 items-center rounded-xl border px-3 font-inter-regular text-xs"
          style={{
            borderColor: extendedColor.action.primary,
            color: extendedColor.action.primary,
          }}
        >
          Unduh template CSV
        </a>
        <span
          className="font-inter-regular text-xs"
          style={{ color: extendedColor.text.secondary }}
        >
          {exam.question_count > 0
            ? `${exam.question_count} soal tersimpan · total bobot ${exam.total_points}`
            : "Belum ada soal tersimpan."}
        </span>
      </div>

      <details
        className="font-inter-regular text-xs leading-5"
        style={{ color: extendedColor.text.secondary }}
      >
        <summary
          className="cursor-pointer font-inter-bold"
          style={{ color: extendedColor.text.primary }}
        >
          Cara mengisi
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>Satu baris per soal. Pemisah kolom titik koma (;).</li>
          <li>
            <Code>tipe</Code>:{" "}
            {exam.question_types.map((type, index) => (
              <span key={type}>
                {index > 0 && ", "}
                <Code>{questionTypeCsvNames[type]}</Code> (
                {questionTypeLabels[type].toLowerCase()})
              </span>
            ))}
          </li>
          {exam.question_types.includes("multiple_choice") && (
            <li>
              Kunci pilihan ganda: satu huruf <Code>A</Code>–<Code>E</Code>.
            </li>
          )}
          <li>
            <Code>bobot</Code> boleh kosong (dianggap 1); desimal boleh pakai
            koma, mis. <Code>2,5</Code>.
          </li>
          {exam.question_types.some((type) => type !== "multiple_choice") && (
            <li>
              <Code>kata_kunci</Code> (opsional) dipisah koma, membantu
              penilaian isian/uraian.
            </li>
          )}
        </ul>
        {/* <pre
          className="mt-2 overflow-x-auto rounded-lg p-2 font-inter-regular text-[10px] leading-4"
          style={{
            backgroundColor: extendedColor.surface.subtle,
            color: extendedColor.text.primary,
          }}
        >
          {["nomor;tipe;pertanyaan;kunci_jawaban;bobot;kata_kunci"]
            .concat(
              QUESTION_TYPES.filter((type) =>
                exam.question_types.includes(type),
              ).map((type) => EXAMPLES[type]!),
            )
            .join("\n")}
        </pre> */}
      </details>

      {graded ? (
        <Alert tone="warning">
          *Sudah ada lembar jawaban yang dinilai, sehingga kunci jawaban tidak
          bisa diganti lagi.
        </Alert>
      ) : (
        <FileDrop
          accept=".csv,text/csv"
          label={
            exam.question_count > 0
              ? "Ganti kunci jawaban"
              : "Pilih atau seret file CSV"
          }
          hint="CSV dari template, maksimal 1 MB"
          disabled={progress !== null}
          progress={progress}
          onFile={upload}
        />
      )}

      {imported && (
        <Alert tone="success">
          {imported.question_count} soal tersimpan (
          {QUESTION_TYPES.filter((type) => imported.by_type[type] > 0)
            .map(
              (type) =>
                `${imported.by_type[type]} ${questionTypeLabels[type].toLowerCase()}`,
            )
            .join(", ")}
          ), total bobot {imported.total_points}.
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {rowErrors.length > 0 && (
        <div
          className="max-h-64 overflow-auto rounded-lg border"
          style={{ borderColor: extendedColor.border.default }}
        >
          <table className="w-full font-inter-regular text-[11px]">
            <thead
              style={{
                backgroundColor: extendedColor.surface.subtle,
                color: extendedColor.text.secondary,
              }}
            >
              <tr>
                <th className="px-2 py-1 text-left">Baris</th>
                <th className="px-2 py-1 text-left">Kolom</th>
                <th className="px-2 py-1 text-left">Masalah</th>
              </tr>
            </thead>
            <tbody style={{ color: extendedColor.text.primary }}>
              {rowErrors.map((rowError, index) => (
                <tr
                  key={index}
                  className="border-t"
                  style={{ borderColor: extendedColor.border.default }}
                >
                  <td className="px-2 py-1">{rowError.row}</td>
                  <td className="px-2 py-1">{rowError.column ?? "-"}</td>
                  <td className="px-2 py-1">
                    {rowErrorMessages[rowError.code] ?? rowError.message}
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
