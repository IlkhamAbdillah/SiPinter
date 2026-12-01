import { extendedColor } from "@/utils/extendedColor";
import { type Question, questionTypeLabels } from "../types/exam";
import { Badge } from "./ui";

/** The exam's questions and answer keys as saved from the CSV. Collapsed by default to keep the page short. */
export function QuestionList({ questions, totalPoints }: { questions: Question[]; totalPoints: number }) {
  const cell = "px-3 py-2 text-left align-top";
  return (
    <details
      className="group rounded-2xl border p-5 shadow-sm"
      style={{ backgroundColor: extendedColor.surface.default, borderColor: extendedColor.border.default }}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <svg
            aria-hidden="true"
            className="size-4 transition-transform group-open:rotate-90"
            viewBox="0 0 24 24"
            fill="none"
            stroke={extendedColor.text.secondary}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
          <span className="font-inter-bold text-sm" style={{ color: extendedColor.text.primary }}>
            Daftar soal & kunci jawaban
          </span>
        </span>
        <Badge tone={questions.length > 0 ? "info" : "neutral"}>
          {questions.length} soal · total bobot {totalPoints}
        </Badge>
      </summary>

      {questions.length === 0 ? (
        <p className="mt-4 font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
          Belum ada soal. Unggah CSV kunci jawaban di kartu nomor 2.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] font-inter-regular text-xs">
            <thead style={{ color: extendedColor.text.secondary }}>
              <tr className="border-b" style={{ borderColor: extendedColor.border.default }}>
                <th className={`${cell} w-12`}>No</th>
                <th className={`${cell} w-28`}>Tipe</th>
                <th className={cell}>Pertanyaan</th>
                <th className={cell}>Kunci jawaban</th>
                <th className={`${cell} w-16 text-right`}>Bobot</th>
                <th className={`${cell} w-48`}>Kata kunci</th>
              </tr>
            </thead>
            <tbody style={{ color: extendedColor.text.primary }}>
              {questions.map((question) => (
                <tr key={question.question_id} className="border-b" style={{ borderColor: extendedColor.border.default }}>
                  <td className={`${cell} font-iosevka-charon-mono-bold`}>{question.question_number}</td>
                  <td className={cell}>
                    <Badge tone="info">{questionTypeLabels[question.question_type]}</Badge>
                  </td>
                  <td className={`${cell} whitespace-pre-wrap`}>{question.question_text}</td>
                  <td className={`${cell} whitespace-pre-wrap`}>
                    {question.answer_key ? (
                      question.question_type === "multiple_choice" ? (
                        <span className="font-iosevka-charon-mono-bold" style={{ color: extendedColor.action.primary }}>
                          {question.answer_key.correct_answer}
                        </span>
                      ) : (
                        question.answer_key.correct_answer
                      )
                    ) : (
                      <span style={{ color: extendedColor.status.warning }}>Belum ada</span>
                    )}
                  </td>
                  <td className={`${cell} text-right`}>{question.points}</td>
                  <td className={cell} style={{ color: extendedColor.text.secondary }}>
                    {question.answer_key?.keywords ?? "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
