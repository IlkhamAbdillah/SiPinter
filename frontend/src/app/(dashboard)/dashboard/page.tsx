import { Button } from "@/components/layout/Button";
import { getCurrentUser } from "@/features/auth/server/get-current-user";
import { extendedColor } from "@/utils/extendedColor";
import Image from "next/image";

const metrics = [
  {
    label: "Total mahasiswa",
    value: "10",
    note: "Seluruh lembar diterima",
    icon: "people",
    tint: extendedColor.status["warning-surface"],
    iconColor: extendedColor.action.primary,
  },
  {
    label: "Soal pilihan ganda",
    value: "15",
    note: "Bobot 40 poin",
    icon: "multiple",
    tint: extendedColor.status["info-surface"],
    iconColor: extendedColor.status.info,
  },
  {
    label: "Soal esai",
    value: "3",
    note: "Bobot 60 poin",
    icon: "essay",
    tint: extendedColor.status["success-surface"],
    iconColor: extendedColor.surface.accent,
  },
  {
    label: "Nilai maksimal",
    value: "100",
    note: "KKM 65",
    icon: "score",
    tint: extendedColor.status["warning-surface"],
    iconColor: extendedColor.status.warning,
  },
] as const;

type MetricIconName = (typeof metrics)[number]["icon"];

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

function BooksIllustration() {
  return (
    <svg
      aria-hidden="true"
      className="h-24 w-32"
      viewBox="0 0 144 96"
      fill="none"
    >
      <path
        d="M10 72h106a7 7 0 0 1 0 14H10a7 7 0 0 1 0-14Z"
        fill={extendedColor.auth.ivory}
      />
      <path
        d="M16 74h98v10H16a5 5 0 0 1 0-10Z"
        fill={extendedColor.status.warning}
      />
      <path
        d="M9 55h102a7 7 0 0 1 0 14H9a7 7 0 0 1 0-14Z"
        fill={extendedColor.status.info}
      />
      <path
        d="M15 57h92v10H15a5 5 0 0 1 0-10Z"
        fill={extendedColor.auth.ivory}
      />
      <path
        d="M12 38h91a7 7 0 0 1 0 14H12a7 7 0 0 1 0-14Z"
        fill={extendedColor.surface.accent}
      />
      <path
        d="M18 40h80v10H18a5 5 0 0 1 0-10Z"
        fill={extendedColor.status["info-surface"]}
      />
      <path
        d="M108 35c1-13 9-21 20-25 0 12-4 20-15 25"
        fill={extendedColor.status.success}
      />
      <path
        d="M112 39c8-8 16-9 23-5-6 6-13 9-23 5Z"
        fill={extendedColor.status["success-surface"]}
      />
      <path
        d="M112 43c2-9 1-17-2-24m2 20 15-8"
        stroke={extendedColor.surface.accent}
        strokeLinecap="round"
        strokeWidth="2"
      />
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

export default async function DashboardPage() {
  const user = await getCurrentUser();
  const firstName = user?.name.split(" ")[0] ?? "Dosen";

  return (
    <div className="mx-auto max-w-7xl">
      <header className="mb-5">
        <h1
          className="font-inter-bold text-3xl"
          style={{ color: extendedColor.text.primary }}
        >
          Selamat datang, {firstName}!
        </h1>
        <p
          className="mt-1 font-inter-regular text-xs"
          style={{ color: extendedColor.text.secondary }}
        >
          Pantau progres koreksi Ujian Tengah Semester Komputasi Awan dalam satu
          ruang kerja.
        </p>
      </header>

      <section
        aria-label="Ujian aktif"
        className="relative flex min-h-[150px] items-center justify-between overflow-hidden rounded-2xl px-5 py-5 sm:px-7"
        style={{ backgroundColor: extendedColor.surface.accent }}
      >
        <div className="relative z-10">
          <h2
            className="font-iosevka-charon-mono-bold text-3xl"
            style={{ color: extendedColor.auth.ivory }}
          >
            Ujian Tengah Semester
          </h2>
          <p
            className="mt-1 font-inter-regular text-xs"
            style={{ color: extendedColor.auth.ivory }}
          >
            Komputasi Awan · Kelas IF-5A
          </p>
          <p
            className="mt-2 flex items-center gap-2 font-inter-regular text-[11px]"
            style={{ color: extendedColor.status["info-surface"] }}
          >
            <svg
              aria-hidden="true"
              className="size-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <rect x="4" y="6" width="16" height="14" rx="2" />
              <path d="M8 4v4m8-4v4M4 10h16" />
            </svg>
            Rabu, 16 Oktober
          </p>
        </div>
        <div className="absolute bottom-1 right-3 opacity-90 sm:static sm:mr-2">
          <Image
            src="/images/bookstack.webp"
            alt=""
            width={180}
            height={120}
            className="h-24 w-32 sm:h-28 sm:w-36"
          />
        </div>
      </section>

      <section
        aria-label="Ringkasan ujian"
        className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4"
      >
        {metrics.map((metric) => (
          <article
            key={metric.label}
            className="rounded-2xl border p-4 shadow-sm"
            style={{
              backgroundColor: extendedColor.surface.default,
              borderColor: extendedColor.border.default,
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <p
                className="font-inter-regular text-[11px]"
                style={{ color: extendedColor.text.secondary }}
              >
                {metric.label}
              </p>
              <span
                className="grid size-7 shrink-0 place-items-center rounded-lg"
                style={{
                  backgroundColor: metric.tint,
                  color: metric.iconColor,
                }}
              >
                <MetricIcon name={metric.icon} />
              </span>
            </div>
            <p
              className="mt-1 font-inter-extra-bold text-xl"
              style={{ color: extendedColor.text.primary }}
            >
              {metric.value}
            </p>
            <p
              className="mt-1 font-inter-regular text-[10px]"
              style={{ color: extendedColor.text.secondary }}
            >
              {metric.note}
            </p>
          </article>
        ))}
      </section>

      <section
        aria-labelledby="upload-heading"
        className="mt-4 rounded-2xl border p-5 shadow-sm sm:p-6"
        style={{
          backgroundColor: extendedColor.surface.default,
          borderColor: extendedColor.border.default,
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-xl"
              style={{
                backgroundColor: extendedColor.status["warning-surface"],
                color: extendedColor.action.primary,
              }}
            >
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
                <path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10z" />
                <path d="M13 3v7h7M12 17v-5m-2 2 2-2 2 2" />
              </svg>
            </span>
            <div>
              <h2
                id="upload-heading"
                className="font-inter-regular text-base"
                style={{ color: extendedColor.text.primary }}
              >
                Upload dokumen
              </h2>
              <p
                className="mt-1 max-w-2xl font-inter-regular text-xs leading-5"
                style={{ color: extendedColor.text.secondary }}
              >
                Unggah lembar soal, kunci jawaban, dan lembar kerja mahasiswa
                secara massal dalam format PDF.
              </p>
            </div>
          </div>
          <span
            className="shrink-0 rounded-full px-2 py-1 font-inter-regular text-[10px]"
            style={{
              backgroundColor: extendedColor.status["info-surface"],
              color: extendedColor.status.info,
            }}
          >
            9 file tersimpan
          </span>
        </div>
        <div className="mt-5 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <p
            className="font-inter-regular text-[11px]"
            style={{ color: extendedColor.status.success }}
          >
            Semua dokumen utama lengkap.
          </p>
          <form action="/answer-sheets" method="get">
            <Button variant="primary" size="sm" type="submit">
              <ArrowIcon />
              Upload dokumen
            </Button>
          </form>
        </div>
      </section>

      <section
        aria-labelledby="results-heading"
        className="mt-4 rounded-2xl border p-5 shadow-sm sm:p-6"
        style={{
          backgroundColor: extendedColor.surface.default,
          borderColor: extendedColor.border.default,
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-xl"
              style={{
                backgroundColor: extendedColor.status["success-surface"],
                color: extendedColor.surface.accent,
              }}
            >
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
                <path d="M4 19V5m0 14h16" />
                <path d="m7 15 4-4 3 2 5-6" />
                <path d="M16 7h3v3" />
              </svg>
            </span>
            <div>
              <h2
                id="results-heading"
                className="font-inter-regular text-base"
                style={{ color: extendedColor.text.primary }}
              >
                Rekapitulasi nilai
              </h2>
              <p
                className="mt-1 max-w-2xl font-inter-regular text-xs leading-5"
                style={{ color: extendedColor.text.secondary }}
              >
                Tinjau distribusi nilai akhir dan unduh spreadsheet untuk
                integrasi portal akademik.
              </p>
            </div>
          </div>
          <span
            className="shrink-0 rounded-full px-2 py-1 font-inter-regular text-[10px]"
            style={{
              backgroundColor: extendedColor.status["success-surface"],
              color: extendedColor.status.success,
            }}
          >
            7 nilai terverifikasi
          </span>
        </div>
        <div className="mt-5 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <p
            className="font-inter-regular text-[11px]"
            style={{ color: extendedColor.status.warning }}
          >
            3 nilai menunggu konfirmasi
          </p>
          <form action="/results" method="get">
            <Button variant="secondary" size="sm" type="submit">
              <ArrowIcon />
              Lihat rekapitulasi
            </Button>
          </form>
        </div>
      </section>
    </div>
  );
}
