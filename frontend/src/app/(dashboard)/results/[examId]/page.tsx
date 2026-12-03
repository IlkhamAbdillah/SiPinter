import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge, Card, CardHeading } from "@/features/exams/components/ui";
import {
  type AnswerSheet,
  type Exam,
  QUESTION_TYPES,
  type Question,
  questionTypeColumnLabels,
} from "@/features/exams/types/exam";
import { ResultsActions } from "@/features/results/components/results-actions";
import { formatPoints, roundPoints, toPoints } from "@/features/exams/score";
import { serverGet } from "@/lib/server-api";
import { extendedColor } from "@/utils/extendedColor";
import { Button } from "@/components/layout/Button";

/** Pass mark as a share of the total points (65 of 100). */
const PASSING_SCORE = 65;
const cellClass = "whitespace-nowrap px-3 py-2.5 text-left";

export default async function ExamResultsPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  const { examId } = await params;
  if (!/^\d{1,9}$/.test(examId)) notFound();

  const [exam, sheets, questions] = await Promise.all([
    serverGet<Exam>(`/api/exams/${examId}`),
    serverGet<AnswerSheet[]>(`/api/exams/${examId}/answer-sheets`),
    serverGet<Question[]>(`/api/exams/${examId}/questions`),
  ]);

  // One score column per question type the exam actually has questions of.
  const types = QUESTION_TYPES.filter((type) =>
    questions.some((question) => question.question_type === type),
  );
  // Scores are shown in points out of the total points (bobot), overall and per question type.
  const totalPoints = questions.reduce(
    (sum, question) => sum + question.points,
    0,
  );
  const typePoints = Object.fromEntries(
    types.map((type) => [
      type,
      questions
        .filter((question) => question.question_type === type)
        .reduce((sum, question) => sum + question.points, 0),
    ]),
  ) as Record<(typeof types)[number], number>;
  const passMark = roundPoints((PASSING_SCORE / 100) * totalPoints);

  // Final results only: a score counts once the lecturer has verified it.
  const final = sheets.filter(
    (sheet) => sheet.verification_status === "verified" && sheet.score !== null,
  );
  const scores = final.map((sheet) => sheet.score!);
  const average = scores.length
    ? scores.reduce((total, score) => total + score, 0) / scores.length
    : null;
  const highest = scores.length ? Math.max(...scores) : null;
  const lowest = scores.length ? Math.min(...scores) : null;
  const passed = scores.filter((score) => score >= PASSING_SCORE).length;

  const exportColumns = [
    "NIM",
    "Nama",
    ...types.map(
      (type) =>
        `${questionTypeColumnLabels[type]} (dari ${roundPoints(typePoints[type])})`,
    ),
    `Total (dari ${roundPoints(totalPoints)})`,
    "Status",
  ];
  const exportRows = sheets.map((sheet) => [
    sheet.student_id,
    sheet.student_name,
    ...types.map((type) =>
      toPoints(sheet.type_scores[type] ?? null, typePoints[type]),
    ),
    toPoints(sheet.score, totalPoints),
    resultStatus(sheet),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Link href="/results" style={{ color: extendedColor.action.primary }}>
        <Button variant="primary" size="sm" className="text-sm mb-5">
          ← Kembali ke daftar ujian
        </Button>
      </Link>

      <header>
        <h1
          className="font-inter-bold text-4xl"
          style={{ color: extendedColor.text.primary }}
        >
          Rekapitulasi Nilai
        </h1>
        <p
          className="mt-1 font-iosevka-charon-mono-bold text-md leading-5"
          style={{ color: extendedColor.text.secondary }}
        >
          {exam.exam_name}
        </p>
      </header>

      <section
        aria-label="Ringkasan nilai"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <SummaryCard
          label="Rata-rata"
          value={formatPoints(average, totalPoints)}
        />
        <SummaryCard
          label="Tertinggi"
          value={formatPoints(highest, totalPoints)}
        />
        <SummaryCard
          label="Terendah"
          value={formatPoints(lowest, totalPoints)}
        />
        <SummaryCard
          label={`Lulus (nilai ≥ ${passMark}/${roundPoints(totalPoints)})`}
          value={`${passed}/${final.length}`}
        />
      </section>

      <Card className="overflow-hidden p-0" labelledBy="final-scores-heading">
        <div className="px-4 py-3">
          <CardHeading
            id="final-scores-heading"
            title="Tabel Nilai Akhir Siswa"
          />
        </div>
        {sheets.length === 0 ? (
          <p
            className="px-4 pb-4 font-inter-regular text-xs"
            style={{ color: extendedColor.text.secondary }}
          >
            Belum ada lembar jawaban untuk ujian ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] font-inter-regular text-xs">
              <thead
                style={{
                  backgroundColor: extendedColor.surface.subtle,
                  color: extendedColor.text.secondary,
                }}
              >
                <tr
                  className="border-y"
                  style={{ borderColor: extendedColor.border.default }}
                >
                  <th className={cellClass}>No</th>
                  <th className={cellClass}>NIM</th>
                  <th className={cellClass}>Nama</th>
                  {types.map((type) => (
                    <th key={type} className={`${cellClass} text-right`}>
                      {questionTypeColumnLabels[type]}
                    </th>
                  ))}
                  <th className={`${cellClass} text-right`}>Total</th>
                  <th className={cellClass}>Status</th>
                </tr>
              </thead>
              <tbody style={{ color: extendedColor.text.primary }}>
                {sheets.map((sheet, index) => (
                  <tr
                    key={sheet.answer_sheet_id}
                    className="border-b"
                    style={{ borderColor: extendedColor.border.default }}
                  >
                    <td className={cellClass}>{index + 1}</td>
                    <td
                      className={`${cellClass} font-iosevka-charon-mono-bold`}
                    >
                      {sheet.student_id}
                    </td>
                    <td className={cellClass}>
                      <Link
                        href={`/answer-sheets/${sheet.answer_sheet_id}`}
                        className="underline-offset-2 hover:underline"
                        style={{ color: extendedColor.action.primary }}
                      >
                        {sheet.student_name}
                      </Link>
                    </td>
                    {types.map((type) => (
                      <td key={type} className={`${cellClass} text-right`}>
                        {formatPoints(
                          sheet.type_scores[type] ?? null,
                          typePoints[type],
                        )}
                      </td>
                    ))}
                    <td className={`${cellClass} text-right font-inter-bold`}>
                      {formatPoints(sheet.score, totalPoints)}
                    </td>
                    <td className={cellClass}>
                      <ResultBadge sheet={sheet} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap justify-end gap-2">
        <ResultsActions
          examName={exam.exam_name}
          columns={exportColumns}
          rows={exportRows}
        />
        <Link
          href="/dashboard"
          className="inline-flex h-10 items-center rounded-xl border px-4 font-inter-regular text-xs"
          style={{
            backgroundColor: extendedColor.status["warning-surface"],
            borderColor: extendedColor.border.default,
            color: extendedColor.action.primary,
          }}
        >
          Selesai - Kembali ke dashboard
        </Link>
      </div>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="min-h-24 p-4">
      <p
        className="font-inter-regular text-[11px]"
        style={{ color: extendedColor.text.secondary }}
      >
        {label}
      </p>
      <p
        className="mt-1 font-inter-extra-bold text-xl"
        style={{ color: extendedColor.text.primary }}
      >
        {value}
      </p>
    </Card>
  );
}

function resultStatus(sheet: AnswerSheet): string {
  if (sheet.score === null) return "Belum dinilai";
  if (sheet.verification_status !== "verified") return "Menunggu verifikasi";
  return sheet.score >= PASSING_SCORE ? "Lulus" : "Belum lulus";
}

function ResultBadge({ sheet }: { sheet: AnswerSheet }) {
  if (sheet.score === null) return <Badge tone="neutral">Belum dinilai</Badge>;
  if (sheet.verification_status !== "verified")
    return <Badge tone="warning">Menunggu verifikasi</Badge>;
  return sheet.score >= PASSING_SCORE ? (
    <Badge tone="success">Lulus</Badge>
  ) : (
    <Badge tone="error">Belum lulus</Badge>
  );
}
