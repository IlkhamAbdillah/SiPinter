"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, apiUpload } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import { errorMessage, skipReason } from "../messages";
import type { Exam, UploadReport } from "../types/exam";
import { FileDrop } from "./file-drop";
import { Alert, Card, CardHeading, Code } from "./ui";

const MAX_PDF_MB = 20;
const MAX_ZIP_MB = 100;

export function AnswerSheetsCard({ exam }: { exam: Exam }) {
  const router = useRouter();
  const [replace, setReplace] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<UploadReport | null>(null);
  const code = exam.exam_code;

  async function upload(file: File) {
    setError(null);
    setReport(null);
    const lower = file.name.toLowerCase();
    const isZip = lower.endsWith(".zip");
    if (!isZip && !lower.endsWith(".pdf")) {
      setError("Unggah file PDF atau ZIP.");
      return;
    }
    const maxMb = isZip ? MAX_ZIP_MB : MAX_PDF_MB;
    if (file.size > maxMb * 1024 * 1024) {
      setError(`Ukuran file melebihi batas ${maxMb} MB.`);
      return;
    }
    setProgress(0);
    try {
      const result = await apiUpload<UploadReport>(`/api/exams/${exam.exam_id}/answer-sheets/upload`, file, {
        fields: { replace: String(replace) },
        onProgress: setProgress,
      });
      setReport(result);
      router.refresh();
    } catch (caught) {
      const naming =
        caught instanceof ApiError && ["INVALID_FILENAME", "EXAM_CODE_MISMATCH"].includes(caught.code)
          ? ` Nama file harus ${code}.zip atau ${code}_<NIM>.pdf (file Anda: ${file.name}).`
          : "";
      setError(errorMessage(caught) + naming);
    } finally {
      setProgress(null);
    }
  }

  return (
    <Card labelledBy="answer-sheets-heading" className="flex flex-col gap-4">
      <CardHeading
        id="answer-sheets-heading"
        title="3. Lembar jawaban mahasiswa"
        description={
          code ? (
            <>
              Satu ZIP berisi semua PDF: <Code>{code}.zip</Code> berisi <Code>{code}_01.pdf</Code>,{" "}
              <Code>{code}_02.pdf</Code>, ... Untuk satu mahasiswa: <Code>{code}_&lt;NIM&gt;.pdf</Code>.
            </>
          ) : undefined
        }
      />

      {!code ? (
        <Alert tone="warning">Ujian ini belum punya kode. Isi kode ujian lewat Edit ujian sebelum mengunggah.</Alert>
      ) : (
        <>
          <FileDrop
            accept=".pdf,.zip,application/pdf,application/zip"
            label="Pilih atau seret PDF / ZIP"
            hint={`PDF maks. ${MAX_PDF_MB} MB, ZIP maks. ${MAX_ZIP_MB} MB`}
            disabled={progress !== null}
            progress={progress}
            onFile={upload}
          />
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
            <span>
              Ganti file yang sudah ada
              <span className="block text-[11px]" style={{ color: extendedColor.text.secondary }}>
                Hanya untuk lembar yang belum diverifikasi. Jawaban dan nilai lama akan dihapus.
              </span>
            </span>
          </label>
        </>
      )}

      {error && <Alert tone="error">{error}</Alert>}
      {report && <UploadResult report={report} />}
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
        {report.skipped.length > 0 && `, ${report.skipped.length} file dilewati`}.
      </Alert>
      {report.skipped.length > 0 && (
        <div className="max-h-56 overflow-auto rounded-lg border" style={{ borderColor: extendedColor.border.default }}>
          <table className="w-full font-inter-regular text-[11px]">
            <thead style={{ backgroundColor: extendedColor.surface.subtle, color: extendedColor.text.secondary }}>
              <tr>
                <th className="px-2 py-1 text-left">File</th>
                <th className="px-2 py-1 text-left">Alasan dilewati</th>
              </tr>
            </thead>
            <tbody style={{ color: extendedColor.text.primary }}>
              {report.skipped.map((entry, index) => (
                <tr key={index} className="border-t" style={{ borderColor: extendedColor.border.default }}>
                  <td className="whitespace-nowrap px-2 py-1">{entry.filename}</td>
                  <td className="px-2 py-1">{skipReason(entry.code, entry.message)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
