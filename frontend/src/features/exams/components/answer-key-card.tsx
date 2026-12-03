"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/layout/Button";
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
import { AnswerKeyExtract } from "./answer-key-extract";
import { FileDrop } from "./file-drop";
import { Alert, Card, CardHeading, Code } from "./ui";
import { CircleExclamationPoint } from "lucide-react";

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
  const guideDialogRef = useRef<HTMLDialogElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);
  const [imported, setImported] = useState<AnswerKeyImport | null>(null);
  const graded = exam.graded_count > 0;
  const templateUrl = `/api/exams/${exam.exam_id}/answer-key/template`;

  function closeGuide() {
    guideDialogRef.current?.close();
  }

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
    <Card
      labelledBy="answer-key-heading"
      className="flex flex-col gap-4 self-stretch"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CardHeading id="answer-key-heading" title="2. Kunci jawaban (CSV)" />
        <button
          type="button"
          className="inline-flex w-fit items-center gap-1.5 font-inter-regular text-xs hover:opacity-80 hover:cursor-pointer"
          style={{ color: extendedColor.action.primary }}
          onClick={() => guideDialogRef.current?.showModal()}
        >
          <CircleExclamationPoint
            size={14}
            aria-hidden="true"
            className="shrink-0"
          />
          <span className="underline underline-offset-2">Cara mengisi</span>
        </button>
      </div>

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
          className="flex-1"
        />
      )}
      {!graded && <AnswerKeyExtract exam={exam} onImported={setImported} />}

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

      <dialog
        ref={guideDialogRef}
        aria-labelledby={`answer-key-guide-${exam.exam_id}`}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeGuide();
        }}
        className="m-auto max-h-[85vh] w-[min(640px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border p-0 shadow-xl backdrop:bg-black/40"
        style={{
          backgroundColor: extendedColor.surface.default,
          borderColor: extendedColor.border.default,
        }}
      >
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2
                id={`answer-key-guide-${exam.exam_id}`}
                className="font-inter-bold text-base"
                style={{ color: extendedColor.text.primary }}
              >
                Cara mengisi template CSV
              </h2>
              <p
                className="mt-1 font-inter-regular text-xs"
                style={{ color: extendedColor.text.secondary }}
              >
                Ikuti format kolom berikut agar kunci jawaban bisa diimpor.
              </p>
            </div>
            <button
              type="button"
              onClick={closeGuide}
              aria-label="Tutup panduan"
              className="rounded-lg px-2 font-inter-regular text-xl leading-none"
              style={{ color: extendedColor.text.secondary }}
            >
              ×
            </button>
          </div>

          <div
            className="mt-4 font-inter-regular text-xs leading-5"
            style={{ color: extendedColor.text.secondary }}
          >
            <ul className="list-disc space-y-1 pl-4">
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
                <Code>bobot</Code> boleh kosong (dianggap 1); desimal boleh
                pakai koma, mis. <Code>2,5</Code>.
              </li>
              {exam.question_types.some(
                (type) => type !== "multiple_choice",
              ) && (
                <li>
                  <Code>kata_kunci</Code> (opsional) dipisah koma, membantu
                  penilaian isian/uraian.
                </li>
              )}
            </ul>
          </div>

          <pre
            className="mt-4 overflow-x-auto rounded-lg p-3 font-inter-regular text-[10px] leading-4"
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
          </pre>

          <div className="mt-5 flex justify-end">
            <Button variant="primary" size="sm" onClick={closeGuide}>
              Mengerti
            </Button>
          </div>
        </div>
      </dialog>
    </Card>
  );
}
