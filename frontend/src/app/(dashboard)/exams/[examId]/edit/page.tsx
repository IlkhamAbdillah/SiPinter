import Link from "next/link";
import { notFound } from "next/navigation";
import { ExamForm } from "@/features/exams/components/exam-form";
import { Card, CardHeading } from "@/features/exams/components/ui";
import type { Exam } from "@/features/exams/types/exam";
import { serverGet } from "@/lib/server-api";
import { extendedColor } from "@/utils/extendedColor";

export default async function EditExamPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  if (!/^\d{1,9}$/.test(examId)) notFound();
  const exam = await serverGet<Exam>(`/api/exams/${examId}`);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/exams/${exam.exam_id}`} className="font-inter-regular text-xs" style={{ color: extendedColor.action.primary }}>
        ← Kembali ke ujian
      </Link>
      <Card labelledBy="edit-exam-heading">
        <CardHeading
          id="edit-exam-heading"
          title="Edit ujian"
          description="Mengganti kode ujian tidak memindahkan file yang sudah diunggah; upload berikutnya memakai kode baru."
        />
        <div className="mt-4">
          <ExamForm mode="edit" exam={exam} />
        </div>
      </Card>
    </div>
  );
}
