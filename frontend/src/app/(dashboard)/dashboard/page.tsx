import Image from "next/image";
import Link from "next/link";

import { buttonColors, buttonVariants } from "@/components/layout/Button";
import { getCurrentUser } from "@/features/auth/server/get-current-user";
import { formatDate } from "@/features/exams/components/ui";
import type { Exam } from "@/features/exams/types/exam";
import { serverGet } from "@/lib/server-api";
import { extendedColor } from "@/utils/extendedColor";

type MetricIconName = "people" | "multiple" | "essay" | "score";

function MetricIcon({ name }: { name: MetricIconName }) {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
    >
      {name === "people" && (
        <>
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 19v-1a5.5 5.5 0 0 1 11 0v1zM16 5.3a3 3 0 0 1 0 5.8M17 14a4.8 4.8 0 0 1 3.5 4.6v.4" />
        </>
      )}
      {name === "multiple" && (
        <>
          <rect x="5" y="4" width="14" height="16" rx="2" />
          <path d="M8 8h8M8 12h4M8 16h3m3-4 1.2 1.2L18 11" />
        </>
      )}
      {name === "essay" && (
        <>
          <path d="M7 3.5h7l4 4V20H7z" />
          <path d="M14 3.5V8h4M10 12h5m-5 4h5" />
        </>
      )}
      {name === "score" && (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="m8.5 12 2.2 2.2 4.8-5" />
        </>
      )}
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  );
}

type Metric = {
  label: string;
  value: string;
  note: string;
  icon: MetricIconName;
  tint: string;
  iconColor: string;
};

export default async function DashboardPage() {
  const [user, exams] = await Promise.all([getCurrentUser(), serverGet<Exam[]>("/api/exams")]);
  const firstName = user?.name.split(" ")[0] ?? "Dosen";

  if (exams.length === 0) {
    return (
      <div className="mx-auto max-w-7xl">
        <Welcome firstName={firstName} subtitle="Belum ada ujian di ruang kerja Anda." />
        <section
          aria-label="Belum ada ujian"
          className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-14 text-center"
          style={{ backgroundColor: extendedColor.surface.default, borderColor: extendedColor.border.default }}
        >
          <Image src="/images/bookstack.webp" alt="" width={180} height={120} className="h-24 w-32" />
          <h2 className="font-inter-bold text-lg" style={{ color: extendedColor.text.primary }}>
            Belum ada ujian
          </h2>
          <p className="max-w-md font-inter-regular text-xs leading-5" style={{ color: extendedColor.text.secondary }}>
            Buat ujian pertama Anda, lalu unggah soal, kunci jawaban, dan lembar jawaban mahasiswa untuk mulai
            menilai.
          </p>
          <Link href="/exams/create" className={buttonVariants({ variant: "primary", size: "sm" })} style={buttonColors.primary}>
            <ArrowIcon />
            Buat ujian
          </Link>
        </section>
      </div>
    );
  }

  // The most recent exam by date is the one the lecturer is most likely working on.
  const latest = [...exams].sort((a, b) => b.exam_date.localeCompare(a.exam_date) || b.exam_id - a.exam_id)[0]!;
  const sheets = exams.reduce((sum, exam) => sum + exam.answer_sheet_count, 0);
  const graded = exams.reduce((sum, exam) => sum + exam.graded_count, 0);
  const questions = exams.reduce((sum, exam) => sum + exam.question_count, 0);
  const withoutKey = exams.filter((exam) => exam.question_count === 0).length;

  const metrics: Metric[] = [
    {
      label: "Total ujian",
      value: String(exams.length),
      note: withoutKey > 0 ? `${withoutKey} belum punya kunci jawaban` : "Semua sudah punya kunci jawaban",
      icon: "multiple",
      tint: extendedColor.status["info-surface"],
      iconColor: extendedColor.status.info,
    },
    {
      label: "Lembar jawaban",
      value: String(sheets),
      note: `${questions} soal di semua ujian`,
      icon: "people",
      tint: extendedColor.status["warning-surface"],
      iconColor: extendedColor.action.primary,
    },
    {
      label: "Sudah dinilai",
      value: String(graded),
      note: sheets > 0 ? `${Math.round((graded / sheets) * 100)}% dari lembar jawaban` : "Belum ada lembar jawaban",
      icon: "score",
      tint: extendedColor.status["success-surface"],
      iconColor: extendedColor.surface.accent,
    },
    {
      label: "Belum dinilai",
      value: String(sheets - graded),
      note: sheets - graded > 0 ? "Jalankan penilaian otomatis" : "Semua lembar sudah dinilai",
      icon: "essay",
      tint: extendedColor.status["warning-surface"],
      iconColor: extendedColor.status.warning,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl">
      <Welcome firstName={firstName} subtitle="Pantau progres koreksi ujian Anda dalam satu ruang kerja." />

      <section
        aria-label="Ujian terbaru"
        className="relative flex min-h-[150px] items-center justify-between overflow-hidden rounded-2xl px-5 py-5 sm:px-7"
        style={{ backgroundColor: extendedColor.surface.accent }}
      >
        <div className="relative z-10">
          <p className="font-inter-regular text-[11px]" style={{ color: extendedColor.status["info-surface"] }}>
            Ujian terbaru
          </p>
          <h2 className="font-iosevka-charon-mono-bold text-3xl" style={{ color: extendedColor.auth.ivory }}>
            {latest.exam_name}
          </h2>
          <p className="mt-1 font-inter-regular text-xs" style={{ color: extendedColor.auth.ivory }}>
            {latest.exam_code ?? "tanpa kode"} · {latest.answer_sheet_count} lembar jawaban · {latest.graded_count}{" "}
            dinilai
          </p>
          <p
            className="mt-2 flex items-center gap-2 font-inter-regular text-[11px]"
            style={{ color: extendedColor.status["info-surface"] }}
          >
            <svg aria-hidden="true" className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="4" y="6" width="16" height="14" rx="2" />
              <path d="M8 4v4m8-4v4M4 10h16" />
            </svg>
            {formatDate(latest.exam_date)}
          </p>
        </div>
        <div className="absolute bottom-1 right-3 opacity-90 sm:static sm:mr-2">
          <Image src="/images/bookstack.webp" alt="" width={180} height={120} className="h-24 w-32 sm:h-28 sm:w-36" />
        </div>
      </section>

      <section aria-label="Ringkasan" className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map((metric) => (
          <article
            key={metric.label}
            className="rounded-2xl border p-4 shadow-sm"
            style={{ backgroundColor: extendedColor.surface.default, borderColor: extendedColor.border.default }}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-inter-regular text-[11px]" style={{ color: extendedColor.text.secondary }}>
                {metric.label}
              </p>
              <span
                className="grid size-7 shrink-0 place-items-center rounded-lg"
                style={{ backgroundColor: metric.tint, color: metric.iconColor }}
              >
                <MetricIcon name={metric.icon} />
              </span>
            </div>
            <p className="mt-1 font-inter-extra-bold text-xl" style={{ color: extendedColor.text.primary }}>
              {metric.value}
            </p>
            <p className="mt-1 font-inter-regular text-[10px]" style={{ color: extendedColor.text.secondary }}>
              {metric.note}
            </p>
          </article>
        ))}
      </section>

      <section
        aria-labelledby="latest-heading"
        className="mt-4 rounded-2xl border p-5 shadow-sm sm:p-6"
        style={{ backgroundColor: extendedColor.surface.default, borderColor: extendedColor.border.default }}
      >
        <h2 id="latest-heading" className="font-inter-regular text-base" style={{ color: extendedColor.text.primary }}>
          Progres per ujian
        </h2>
        <ul className="mt-3 divide-y" style={{ borderColor: extendedColor.border.default }}>
          {exams.slice(0, 6).map((exam) => (
            <li key={exam.exam_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <Link
                  href={`/exams/${exam.exam_id}`}
                  className="font-inter-bold text-sm underline-offset-2 hover:underline"
                  style={{ color: extendedColor.text.primary }}
                >
                  {exam.exam_name}
                </Link>
                <p className="font-inter-regular text-[11px]" style={{ color: extendedColor.text.secondary }}>
                  {formatDate(exam.exam_date)} · {exam.graded_count}/{exam.answer_sheet_count} dinilai
                  {user?.role === "admin" && ` · ${exam.lecturer_name}`}
                </p>
              </div>
              {exam.graded_count > 0 && (
                <Link
                  href={`/results/${exam.exam_id}`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                  style={buttonColors.secondary}
                >
                  <ArrowIcon />
                  Rekapitulasi
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Welcome({ firstName, subtitle }: { firstName: string; subtitle: string }) {
  return (
    <header className="mb-5">
      <h1 className="font-inter-bold text-3xl" style={{ color: extendedColor.text.primary }}>
        Selamat datang, {firstName}!
      </h1>
      <p className="mt-1 font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
        {subtitle}
      </p>
    </header>
  );
}
