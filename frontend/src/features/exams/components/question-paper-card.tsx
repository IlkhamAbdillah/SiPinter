"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/layout/Button";
import { apiClient, apiUpload } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import { errorMessage } from "../messages";
import type { Exam } from "../types/exam";
import { FileDrop } from "./file-drop";
import { Alert, Card, CardHeading, formatDateTime } from "./ui";

const MAX_PDF_MB = 20;

export function QuestionPaperCard({ exam }: { exam: Exam }) {
  const router = useRouter();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const paperUrl = `/api/exams/${exam.exam_id}/question-paper`;
  const paper = exam.question_paper;

  async function upload(file: File) {
    setError(null);
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Soal harus berupa file PDF.");
      return;
    }
    if (file.size > MAX_PDF_MB * 1024 * 1024) {
      setError(`Ukuran file melebihi batas ${MAX_PDF_MB} MB.`);
      return;
    }
    setProgress(0);
    try {
      await apiUpload(paperUrl, file, {
        method: "PUT",
        onProgress: setProgress,
      });
      setPreview(false);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setProgress(null);
    }
  }

  async function remove() {
    if (!window.confirm("Hapus file soal ini?")) return;
    setError(null);
    try {
      await apiClient.delete(paperUrl);
      setPreview(false);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <Card
      labelledBy="question-paper-heading"
      className={`flex self-stretch flex-col gap-4 ${preview && paper ? "lg:col-span-3" : ""}`}
    >
      <CardHeading id="question-paper-heading" title="1. Soal (PDF)" />

      {paper ? (
        <div
          className="rounded-lg border px-3 py-2 font-inter-regular text-xs"
          style={{
            borderColor: extendedColor.border.default,
            color: extendedColor.text.primary,
          }}
        >
          <p className="truncate font-inter-bold" title={paper.filename}>
            {paper.filename}
          </p>
          <p style={{ color: extendedColor.text.secondary }}>
            Diunggah {formatDateTime(paper.uploaded_at)}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="h-8"
              onClick={() => setPreview((shown) => !shown)}
            >
              {preview ? "Tutup pratinjau" : "Pratinjau"}
            </Button>
            <a
              href={paperUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center rounded-xl border px-3 font-inter-regular text-xs"
              style={{
                borderColor: extendedColor.border.default,
                color: extendedColor.action.primary,
              }}
            >
              Buka di tab baru
            </a>
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={remove}
            >
              Hapus
            </Button>
          </div>
        </div>
      ) : (
        <p
          className="font-inter-regular text-xs"
          style={{ color: extendedColor.text.secondary }}
        >
          Belum ada file soal.
        </p>
      )}

      <FileDrop
        accept="application/pdf,.pdf"
        label={paper ? "Ganti file soal" : "Pilih atau seret file PDF"}
        hint={`PDF, maksimal ${MAX_PDF_MB} MB`}
        disabled={progress !== null}
        progress={progress}
        onFile={upload}
        className="flex-1"
      />
      {error && <Alert tone="error">{error}</Alert>}

      {preview && paper && (
        <iframe
          title={`Soal ${exam.exam_name}`}
          src={paperUrl}
          className="h-[70vh] w-full rounded-lg border"
          style={{ borderColor: extendedColor.border.default }}
        />
      )}
    </Card>
  );
}
