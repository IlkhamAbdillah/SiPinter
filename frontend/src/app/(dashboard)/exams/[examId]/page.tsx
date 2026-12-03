import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerKeyCard } from "@/features/exams/components/answer-key-card";
import { AnswerSheetList } from "@/features/exams/components/answer-sheet-list";
import { AnswerSheetsCard } from "@/features/exams/components/answer-sheets-card";
import { DeleteExamButton } from "@/features/exams/components/delete-exam-button";
import { GradingCard } from "@/features/exams/components/grading-card";
import { getCurrentUser } from "@/features/auth/server/get-current-user";
import { QuestionPaperCard } from "@/features/exams/components/question-paper-card";
import { buttonColors, buttonVariants } from "@/components/layout/Button";
import {
  Badge,
  Card,
  CardHeading,
  formatDate,
} from "@/features/exams/components/ui";
import {
  type AnswerSheet,
  type Exam,
  type GradingOverview,
  type Question,
  questionTypeLabels,
} from "@/features/exams/types/exam";
import { serverGet } from "@/lib/server-api";
import { cn } from "@/utils/cn";
import { extendedColor } from "@/utils/extendedColor";
import { Button } from "@/components/layout/Button";

export default async function ExamDetailPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  const { examId } = await params;
  if (!/^\d{1,9}$/.test(examId)) notFound();
  const [exam, questions, sheets, grading, user] = await Promise.all([
    serverGet<Exam>(`/api/exams/${examId}`),
    serverGet<Question[]>(`/api/exams/${examId}/questions`),
    serverGet<AnswerSheet[]>(`/api/exams/${examId}/answer-sheets`),
    serverGet<GradingOverview>(`/api/exams/${examId}/grading`),
    getCurrentUser(),
  ]);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <Link
        href="/exams"
        className="font-inter-regular text-xs"
        style={{ color: extendedColor.action.primary }}
      >
        <Button variant="primary" size="sm" className="mr-3 mb-5 h-8">
          ← Kembali ke daftar ujian
        </Button>
      </Link>

      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1
            className="font-inter-bold text-4xl"
            style={{ color: extendedColor.text.primary }}
          >
            {exam.exam_name}
          </h1>
          {/* <p
            className="mt-1 font-inter-regular text-xs"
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
          </p> */}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {exam.question_types.map((type) => (
              <Badge key={type} tone="info">
                {questionTypeLabels[type]}
              </Badge>
            ))}
          </div>
        </div>
        {/* text-xs: globals.css sets `button { font: inherit }` outside a layer, which beats the Button's own size. */}
        <div className="flex gap-2 text-xs">
          <Link
            href={`/exams/${exam.exam_id}/edit`}
            className="font-inter-regular text-xs"
          >
            <Button variant="primary">Edit ujian</Button>
          </Link>
          <DeleteExamButton examId={exam.exam_id} examName={exam.exam_name} />
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <QuestionPaperCard exam={exam} />
        <AnswerKeyCard exam={exam} />
        <AnswerSheetsCard exam={exam} />
      </div>

      <Card labelledBy="questions-heading">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <CardHeading
              id="questions-heading"
              title="Daftar soal & kunci jawaban"
            />
            <Badge tone={questions.length > 0 ? "info" : "neutral"}>
              {questions.length} soal · total bobot {exam.total_points}
            </Badge>
          </div>
          <Link
            href={`/questions/${exam.exam_id}`}
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              "shrink-0",
            )}
            style={buttonColors.secondary}
          >
            Lihat soal & kunci jawaban
          </Link>
        </div>
      </Card>

      {sheets.length > 0 && (
        <GradingCard examId={exam.exam_id} initial={grading} isAdmin={user?.role === "admin"} />
      )}

      <AnswerSheetList sheets={sheets} hasQuestions={exam.question_count > 0} />
    </div>
  );
}
