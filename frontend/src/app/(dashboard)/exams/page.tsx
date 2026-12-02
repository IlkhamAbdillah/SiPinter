import Link from "next/link";
import { ExamForm } from "@/features/exams/components/exam-form";
import {
  Badge,
  Card,
  CardHeading,
  formatDate,
} from "@/features/exams/components/ui";
import type { Exam } from "@/features/exams/types/exam";
import { serverGet } from "@/lib/server-api";
import { extendedColor } from "@/utils/extendedColor";

export default async function ExamsPage() {
  const exams = await serverGet<Exam[]>("/api/exams");

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header>
        <h1
          className="font-iosevka-charon-mono-bold text-4xl"
          style={{ color: extendedColor.text.primary }}
        >
          Ujian
        </h1>
        <p
          className="mt-1 font-inter-regular text-xs"
          style={{ color: extendedColor.text.secondary }}
        >
          Buat ujian, lalu unggah soal, kunci jawaban, dan lembar jawaban
          mahasiswa dari halaman ujian.
        </p>
      </header>

      <Card labelledBy="new-exam-heading">
        <CardHeading
          id="new-exam-heading"
          title="Tambah ujian"
          // description="Template CSV kunci jawaban akan terunduh otomatis setelah ujian dibuat."
        />
        <div className="mt-4">
          <ExamForm mode="create" />
        </div>
      </Card>

      <Card labelledBy="exam-list-heading">
        <div className="flex items-center justify-between gap-2">
          <CardHeading id="exam-list-heading" title="Daftar ujian" />
          <Badge tone="info">{exams.length} ujian</Badge>
        </div>
        {exams.length === 0 ? (
          <p
            className="mt-4 font-inter-regular text-xs"
            style={{ color: extendedColor.text.secondary }}
          >
            Belum ada ujian. Ujian yang Anda buat akan muncul di sini.
          </p>
        ) : (
          <ul
            className="mt-3 divide-y"
            style={{ borderColor: extendedColor.border.default }}
          >
            {exams.map((exam) => (
              <li
                key={exam.exam_id}
                className="border-t first:border-t-0"
                style={{ borderColor: extendedColor.border.default }}
              >
                <Link
                  href={`/exams/${exam.exam_id}`}
                  className="-mx-2 flex flex-col gap-2 rounded-lg px-2 py-3 transition-colors hover:bg-[var(--hover)] sm:flex-row sm:items-center sm:justify-between"
                  style={
                    {
                      "--hover": extendedColor.surface.subtle,
                    } as React.CSSProperties
                  }
                >
                  <div className="min-w-0">
                    <p
                      className="truncate font-inter-bold text-sm"
                      style={{ color: extendedColor.text.primary }}
                    >
                      {exam.exam_name}
                    </p>
                    <p
                      className="mt-0.5 font-inter-regular text-[11px]"
                      style={{ color: extendedColor.text.secondary }}
                    >
                      <span
                        className="font-iosevka-charon-mono-bold"
                        style={{ color: extendedColor.action.primary }}
                      >
                        {exam.exam_code ?? "tanpa kode"}
                      </span>
                      {" · "}
                      {formatDate(exam.exam_date)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={exam.question_paper ? "success" : "neutral"}>
                      {exam.question_paper ? "Soal ada" : "Soal belum ada"}
                    </Badge>
                    <Badge
                      tone={exam.question_count > 0 ? "success" : "neutral"}
                    >
                      {exam.question_count} soal
                    </Badge>
                    <Badge tone="info">
                      {exam.answer_sheet_count} lembar jawaban
                    </Badge>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
