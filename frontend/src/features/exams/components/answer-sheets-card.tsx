"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CircleExclamationPoint } from "lucide-react";
import { ApiError, apiUpload } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import { errorMessage, skipReason } from "../messages";
import type { Exam, UploadReport } from "../types/exam";
import { FileDrop } from "./file-drop";
import { Alert, Card, CardHeading, Code } from "./ui";

type FileState = {
  name: string;
  status: "waiting" | "uploading" | "done" | "error";
  /** 0–1 */
  progress: number;
  message?: string | null;
};

const MAX_PDF_MB = 20;
const MAX_ZIP_MB = 100;

export function AnswerSheetsCard({ exam }: { exam: Exam }) {
  const router = useRouter();
  const guideDialogRef = useRef<HTMLDialogElement>(null);
  const [replace, setReplace] = useState(false);
  const [files, setFiles] = useState<FileState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<UploadReport | null>(null);
  const busy = files.some((file) => file.status === "waiting" || file.status === "uploading");
  const code = exam.exam_code;

  function closeGuide() {
    guideDialogRef.current?.close();
  }

  function check(file: File): string | null {
    const lower = file.name.toLowerCase();
    const isZip = lower.endsWith(".zip");
    if (!isZip && !lower.endsWith(".pdf")) return "Bukan file PDF atau ZIP.";
    const maxMb = isZip ? MAX_ZIP_MB : MAX_PDF_MB;
    if (file.size > maxMb * 1024 * 1024) return `Ukuran file melebihi batas ${maxMb} MB.`;
    return null;
  }

  /** Several files are sent one after another, each with its own progress. */
  async function uploadAll(chosen: File[]) {
    setError(null);
    setReport(null);
    const states: FileState[] = chosen.map((file) => {
      const problem = check(file);
      return { name: file.name, status: problem ? "error" : "waiting", progress: 0, message: problem };
    });
    setFiles(states);
    const update = (index: number, patch: Partial<FileState>) =>
      setFiles((current) => current.map((state, i) => (i === index ? { ...state, ...patch } : state)));

    const total: UploadReport = { uploaded: [], skipped: [], grading_queued: 0 };
    for (const [index, file] of chosen.entries()) {
      if (states[index]!.status === "error") continue;
      update(index, { status: "uploading" });
      try {
        const result = await apiUpload<UploadReport>(`/api/exams/${exam.exam_id}/answer-sheets/upload`, file, {
          fields: { replace: String(replace) },
          onProgress: (fraction) => update(index, { progress: fraction }),
        });
        total.uploaded.push(...result.uploaded);
        total.skipped.push(...result.skipped);
        total.grading_queued += result.grading_queued ?? 0;
        update(index, {
          status: result.uploaded.length > 0 ? "done" : "error",
          progress: 1,
          message:
            result.uploaded.length > 0
              ? `${result.uploaded.length} lembar tersimpan`
              : result.skipped.length > 0
                ? skipReason(result.skipped[0]!.code, result.skipped[0]!.message)
                : "Tidak ada lembar yang tersimpan",
        });
      } catch (caught) {
        const naming =
          caught instanceof ApiError && ["INVALID_FILENAME", "EXAM_CODE_MISMATCH"].includes(caught.code)
            ? ` Nama file harus ${code}.zip, ${code}_<NIM>.pdf atau <NIM>.pdf.`
            : "";
        update(index, { status: "error", message: errorMessage(caught) + naming });
      }
    }
    setReport(total);
    router.refresh();
  }

  return (
    <Card
      labelledBy="answer-sheets-heading"
      className="flex self-stretch flex-col gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CardHeading
          id="answer-sheets-heading"
          title="3. Lembar jawaban mahasiswa"
        />
        <button
          type="button"
          className="inline-flex w-fit items-center gap-1.5 font-inter-regular text-xs hover:cursor-pointer hover:opacity-80"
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

      {!code ? (
        <Alert tone="warning">
          Ujian ini belum punya kode. Isi kode ujian lewat Edit ujian sebelum
          mengunggah.
        </Alert>
      ) : (
        <>
          <FileDrop
            accept=".pdf,.zip,application/pdf,application/zip"
            label="Pilih atau seret PDF / ZIP (bisa beberapa sekaligus)"
            hint={`PDF maks. ${MAX_PDF_MB} MB, ZIP maks. ${MAX_ZIP_MB} MB`}
            disabled={busy}
            progress={null}
            multiple
            onFiles={uploadAll}
            className="flex-1"
          />
          {files.length > 0 && <FileProgressList files={files} />}
          <label
            className="flex items-start gap-2 font-inter-regular text-xs"
            style={{ color: extendedColor.text.primary }}
          >
            <input
              type="checkbox"
              checked={replace}
              onChange={(event) => setReplace(event.target.checked)}
              className="mt-0.5"
              style={{ accentColor: extendedColor.action.primary }}
            />
            <span>Ganti file yang sudah ada</span>
          </label>
        </>
      )}

      {error && <Alert tone="error">{error}</Alert>}
      {report && <UploadResult report={report} />}

      <dialog
        ref={guideDialogRef}
        aria-labelledby={`answer-sheets-guide-${exam.exam_id}`}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeGuide();
        }}
        className="m-auto max-h-[85vh] w-[min(560px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border p-0 shadow-xl backdrop:bg-black/40"
        style={{
          backgroundColor: extendedColor.surface.default,
          borderColor: extendedColor.border.default,
        }}
      >
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <CardHeading
              id={`answer-sheets-guide-${exam.exam_id}`}
              title="Cara mengisi nama file"
              description={
                code ? (
                  <>
                    Satu ZIP berisi semua PDF: <Code>{code}.zip</Code> berisi{" "}
                    <Code>{code}_01.pdf</Code>, <Code>{code}_02.pdf</Code>, ...
                    Untuk satu mahasiswa: <Code>{code}_&lt;NIM&gt;.pdf</Code> atau{" "}
                    <Code>&lt;NIM&gt;.pdf</Code>. Beberapa PDF boleh dipilih sekaligus.
                  </>
                ) : undefined
              }
            />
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
          {!code && (
            <div className="mt-4">
              <Alert tone="warning">
                Kode ujian belum tersedia. Isi kode ujian lewat Edit ujian untuk
                melihat format nama file.
              </Alert>
            </div>
          )}
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={closeGuide}
              className="rounded-lg px-3 py-2 font-inter-bold text-xs"
              style={{
                backgroundColor: extendedColor.action.primary,
                color: extendedColor.auth.ivory,
              }}
            >
              Mengerti
            </button>
          </div>
        </div>
      </dialog>
    </Card>
  );
}

function UploadResult({ report }: { report: UploadReport }) {
  const replaced = report.uploaded.filter((sheet) => sheet.replaced).length;
  return (
    <div className="space-y-2">
      <Alert tone={report.uploaded.length > 0 ? "success" : "warning"}>
        {report.uploaded.length} lembar jawaban tersimpan
        {replaced > 0 && ` (${replaced} mengganti file lama)`}
        {report.skipped.length > 0 &&
          `, ${report.skipped.length} file dilewati`}
        .
        {report.grading_queued > 0 &&
          ` ${report.grading_queued} lembar langsung masuk antrean penilaian AI.`}
      </Alert>
      {report.skipped.length > 0 && (
        <div
          className="max-h-56 overflow-auto rounded-lg border"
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
                <th className="px-2 py-1 text-left">File</th>
                <th className="px-2 py-1 text-left">Alasan dilewati</th>
              </tr>
            </thead>
            <tbody style={{ color: extendedColor.text.primary }}>
              {report.skipped.map((entry, index) => (
                <tr
                  key={index}
                  className="border-t"
                  style={{ borderColor: extendedColor.border.default }}
                >
                  <td className="whitespace-nowrap px-2 py-1">
                    {entry.filename}
                  </td>
                  <td className="px-2 py-1">
                    {skipReason(entry.code, entry.message)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FileProgressList({ files }: { files: FileState[] }) {
  const label = (file: FileState) => {
    if (file.status === "waiting") return "Menunggu";
    if (file.status === "uploading") {
      return file.progress < 1 ? `Mengunggah ${Math.round(file.progress * 100)}%` : "Memproses di server...";
    }
    return file.message ?? (file.status === "done" ? "Selesai" : "Gagal");
  };
  return (
    <ul aria-live="polite" className="max-h-64 space-y-2 overflow-auto">
      {files.map((file, index) => (
        <li key={`${file.name}-${index}`} className="font-inter-regular text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate" style={{ color: extendedColor.text.primary }}>
              {file.name}
            </span>
            <span
              className="shrink-0"
              style={{
                color:
                  file.status === "error"
                    ? extendedColor.status.error
                    : file.status === "done"
                      ? extendedColor.status.success
                      : extendedColor.text.secondary,
              }}
            >
              {label(file)}
            </span>
          </div>
          <div
            className="mt-1 h-1.5 overflow-hidden rounded-full"
            style={{ backgroundColor: extendedColor.surface.subtle }}
            role="progressbar"
            aria-label={file.name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((file.status === "done" ? 1 : file.progress) * 100)}
          >
            <div
              className="h-full rounded-full transition-[width]"
              style={{
                width: `${Math.round((file.status === "done" || file.status === "error" ? 1 : file.progress) * 100)}%`,
                backgroundColor:
                  file.status === "error" ? extendedColor.status.error : extendedColor.action.primary,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
