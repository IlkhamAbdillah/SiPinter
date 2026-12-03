import Link from "next/link";
import { CreateExamDialog } from "@/features/exams/components/create-exam-dialog";
import { buttonColors, buttonVariants } from "@/components/layout/Button";
import { Badge, formatDate } from "@/features/exams/components/ui";
import type { Exam } from "@/features/exams/types/exam";
import { getCurrentUser } from "@/features/auth/server/get-current-user";
import { serverGet } from "@/lib/server-api";
import { cn } from "@/utils/cn";
import { extendedColor } from "@/utils/extendedColor";

export default async function ExamsPage() {
  const [exams, user] = await Promise.all([serverGet<Exam[]>("/api/exams"), getCurrentUser()]);
  // Admins see every lecturer's exams, so each card names its owner.
  const showOwner = user?.role === "admin";

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1
            className="font-inter-bold text-4xl"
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
        </div>
        <Badge tone="info">{exams.length} ujian</Badge>
      </header>

      <ul
        aria-label="Daftar ujian"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        <li>
          <CreateExamDialog />
        </li>
        {exams.map((exam) => (
          <li
            key={exam.exam_id}
            className="flex h-full min-h-36 flex-col justify-between gap-3 rounded-2xl border p-5 shadow-sm transition-colors hover:border-[var(--accent)]"
            style={
              {
                backgroundColor: extendedColor.surface.default,
                borderColor: extendedColor.border.default,
                "--accent": extendedColor.action.primary,
              } as React.CSSProperties
            }
          >
            <Link href={`/exams/${exam.exam_id}`} className="group min-w-0">
              <p
                className="line-clamp-2 font-inter-bold text-sm underline-offset-2 group-hover:underline"
                style={{ color: extendedColor.text.primary }}
              >
                {exam.exam_name}
              </p>
              <p
                className="mt-1 font-inter-regular text-[11px]"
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
              {showOwner && (
                <p className="mt-1 font-inter-regular text-[11px]" style={{ color: extendedColor.text.secondary }}>
                  Dosen: <span style={{ color: extendedColor.text.primary }}>{exam.lecturer_name}</span>
                </p>
              )}
            </Link>
            {/* A recap needs at least one graded answer sheet. */}
            {exam.graded_count > 0 ? (
              <Link
                href={`/results/${exam.exam_id}`}
                className={cn(
                  buttonVariants({ variant: "secondary", size: "sm" }),
                  "w-full",
                )}
                style={buttonColors.secondary}
              >
                Lihat rekapitulasi →
              </Link>
            ) : (
              <span
                role="link"
                aria-disabled="true"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "w-full cursor-not-allowed hover:cursor-not-allowed",
                )}
                style={
                  {
                    ...buttonColors.outline,
                    "--button-fg": extendedColor.text.secondary,
                    "--button-hover": extendedColor.surface.default,
                  } as React.CSSProperties
                }
              >
                Belum ada rekapitulasi
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
