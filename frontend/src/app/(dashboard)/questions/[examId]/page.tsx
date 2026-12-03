import Link from "next/link";
import { notFound } from "next/navigation";

import { QuestionWorkspace } from "@/features/exams/components/question-workspace";
import { formatDate } from "@/features/exams/components/ui";
import type { Exam, Question } from "@/features/exams/types/exam";
import { serverGet } from "@/lib/server-api";
import { extendedColor } from "@/utils/extendedColor";

export default async function ExamQuestionsPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  if (!/^\d{1,9}$/.test(examId)) notFound();

  const [exam, questions] = await Promise.all([
    serverGet<Exam>(`/api/exams/${examId}`),
    serverGet<Question[]>(`/api/exams/${examId}/questions`),
  ]);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <Link href={`/exams/${exam.exam_id}`} className="font-inter-regular text-xs" style={{ color: extendedColor.action.primary }}>
        ← Kembali ke {exam.exam_name}
      </Link>

      <header>
        <h1 className="font-inter-regular text-2xl" style={{ color: extendedColor.text.primary }}>
          Soal & Kunci Jawaban
        </h1>
        <p className="mt-1 font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
          {exam.exam_name}
          {" · "}
          <span className="font-iosevka-charon-mono-bold" style={{ color: extendedColor.action.primary }}>
            {exam.exam_code ?? "tanpa kode"}
          </span>
          {" · "}
          {formatDate(exam.exam_date)}
          {" · "}
          {questions.length} soal, total bobot {exam.total_points}
        </p>
      </header>

      <QuestionWorkspace exam={exam} questions={questions} />
    </div>
  );
}
