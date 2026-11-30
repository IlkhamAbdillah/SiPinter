import { extendedColor } from "@/utils/extendedColor";
import { Button } from "@/components/layout/Button";

const buttonVariants = [
  { label: "Primary", variant: "primary" },
  { label: "Secondary", variant: "secondary" },
  { label: "Outline", variant: "outline" },
] as const;

const colorTokens = Object.entries(extendedColor).flatMap(([group, tokens]) =>
  Object.entries(tokens).map(([token, value]) => ({ group, token, value })),
);

const typographySamples = [
  {
    label: "Page title",
    spec: "Inter Regular · 30 / 115%",
    className: "font-inter-regular text-[30px] leading-[1.15]",
    sample: "Judul halaman",
  },
  {
    label: "Brand",
    spec: "Inter Bold · 22 / Auto",
    className: "font-inter-bold text-[22px]",
    sample: "SiPinter",
  },
  {
    label: "Section title",
    spec: "Inter Regular · 20 / Auto",
    className: "font-inter-regular text-xl",
    sample: "Judul bagian",
  },
  {
    label: "Metric",
    spec: "Inter Extra Bold · 26 / Auto",
    className: "font-inter-extra-bold text-[26px]",
    sample: "75/100",
  },
  {
    label: "Card title",
    spec: "Inter Extra Bold · 14 / Auto",
    className: "font-inter-extra-bold text-sm",
    sample: "Total mahasiswa",
  },
  {
    label: "Body",
    spec: "Inter Regular · 14 / 145%",
    className: "font-inter-regular text-sm leading-[1.45]",
    sample: "Pantau progres koreksi dalam satu ruang kerja.",
  },
  {
    label: "Control",
    spec: "Inter Regular · 12 / Auto",
    className: "font-inter-regular text-xs",
    sample: "Upload dokumen",
  },
  {
    label: "Badge",
    spec: "Inter Regular · 11 / Auto",
    className: "font-inter-regular text-[11px]",
    sample: "OCR selesai",
  },
  {
    label: "Auth title",
    spec: "Iosevka Charon Mono Bold · 32 / Auto",
    className: "font-iosevka-charon-mono-bold text-[32px]",
    sample: "Create an Account",
  },
  {
    label: "Auth field",
    spec: "Iosevka Charon Mono Bold · 18 / Auto",
    className: "font-iosevka-charon-mono-bold text-lg",
    sample: "Email",
  },
  {
    label: "Auth action",
    spec: "Iosevka Charon Mono Bold · 28 / Auto",
    className: "font-iosevka-charon-mono-bold text-[28px]",
    sample: "Sign Up",
  },
  {
    label: "Auth helper",
    spec: "Iosevka Charon Mono Bold · 16 / Auto",
    className: "font-iosevka-charon-mono-bold text-base",
    sample: "Already have an account? Log in",
  },
];

const statusSamples = [
  {
    label: "Success",
    color: extendedColor.status.success,
    surface: extendedColor.status["success-surface"],
  },
  {
    label: "Warning",
    color: extendedColor.status.warning,
    surface: extendedColor.status["warning-surface"],
  },
  {
    label: "Error",
    color: extendedColor.status.error,
    surface: extendedColor.auth.ivory,
  },
  {
    label: "Info",
    color: extendedColor.status.info,
    surface: extendedColor.status["info-surface"],
  },
];

export default function PlaygroundPage() {
  return (
    <main
      className="min-h-screen px-5 py-10 sm:px-8 lg:px-12"
      style={{ backgroundColor: extendedColor.background.canvas }}
    >
      <div
        className="mx-auto max-w-7xl rounded-2xl p-6 shadow-sm sm:p-10"
        style={{ backgroundColor: extendedColor.surface.default }}
      >
        <header className="mb-10">
          <p
            className="font-inter-regular text-sm"
            style={{ color: extendedColor.text.secondary }}
          >
            SiPinter · Global styles
          </p>
          <h1
            className="mt-2 font-inter-bold text-3xl"
            style={{ color: extendedColor.text.primary }}
          >
            Playground
          </h1>
          <p
            className="mt-2 max-w-2xl font-inter-regular text-sm"
            style={{ color: extendedColor.text.secondary }}
          >
            Pratinjau token warna dan tipografi yang tersedia untuk komponen frontend.
          </p>
        </header>

        <section aria-labelledby="typography-heading" className="mb-12">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="typography-heading"
                className="font-inter-bold text-xl"
                style={{ color: extendedColor.text.primary }}
              >
                Tipografi
              </h2>
              <p
                className="mt-1 font-inter-regular text-sm"
                style={{ color: extendedColor.text.secondary }}
              >
                Inter · antarmuka kerja <span className="px-2">/</span> Iosevka Charon Mono Bold · Login &amp; Sign up
              </p>
            </div>
          </div>

          <div
            className="divide-y rounded-xl border"
            style={{ borderColor: extendedColor.border.default }}
          >
            {typographySamples.map((item) => (
              <div
                key={item.label}
                className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(190px,0.8fr)_1.2fr] sm:items-center sm:gap-8"
              >
                <div>
                  <p
                    className="font-inter-bold text-xs"
                    style={{ color: extendedColor.action.primary }}
                  >
                    {item.label}
                  </p>
                  <p
                    className="mt-1 font-inter-regular text-xs"
                    style={{ color: extendedColor.text.secondary }}
                  >
                    {item.spec}
                  </p>
                </div>
                <p className={item.className} style={{ color: extendedColor.text.primary }}>
                  {item.sample}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="buttons-heading" className="mb-12">
          <h2
            id="buttons-heading"
            className="mb-5 font-inter-bold text-xl"
            style={{ color: extendedColor.text.primary }}
          >
            Buttons
          </h2>
          <div className="grid gap-5 lg:grid-cols-3">
            {[
              { title: "Default", disabled: false },
              { title: "Hover · arahkan kursor", disabled: false },
              { title: "Disabled", disabled: true },
            ].map((state) => (
              <div
                key={state.title}
                className="rounded-xl border p-4"
                style={{ borderColor: extendedColor.border.default }}
              >
                <h3
                  className="mb-4 font-inter-extra-bold text-sm"
                  style={{ color: extendedColor.text.primary }}
                >
                  {state.title}
                </h3>
                <div className="space-y-3">
                  {buttonVariants.map((item) => (
                    <div key={item.variant}>
                      <p
                        className="mb-1 font-inter-regular text-[11px]"
                        style={{ color: extendedColor.text.secondary }}
                      >
                        {item.label}
                      </p>
                      <Button
                        className="w-full"
                        variant={item.variant}
                        size="sm"
                        disabled={state.disabled}
                      >
                        <svg
                          aria-hidden="true"
                          className="size-4 shrink-0"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-6-6 6 6-6 6" />
                        </svg>
                        Upload dokumen
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div
            className="mt-5 flex flex-wrap items-center gap-5 rounded-xl border p-4 sm:p-5"
            style={{ borderColor: extendedColor.border.default }}
          >
            <Button variant="auth" size="auth">
              Sign Up
            </Button>
            <div>
              <p
                className="font-inter-extra-bold text-sm"
                style={{ color: extendedColor.text.primary }}
              >
                Autentikasi · daftar
              </p>
              <p
                className="mt-1 font-inter-regular text-sm"
                style={{ color: extendedColor.text.secondary }}
              >
                Surface accent · 255 × 51 px · Iosevka Charon Mono Bold
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="components-heading" className="mb-12">
          <h2
            id="components-heading"
            className="mb-5 font-inter-bold text-xl"
            style={{ color: extendedColor.text.primary }}
          >
            Contoh komponen
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div
              className="rounded-xl border p-5"
              style={{
                backgroundColor: extendedColor.surface.subtle,
                borderColor: extendedColor.border.default,
              }}
            >
              <p
                className="font-inter-extra-bold text-sm"
                style={{ color: extendedColor.text.primary }}
              >
                Tombol aksi utama
              </p>
              <Button className="mt-4" variant="primary" size="md">
                Simpan perubahan
              </Button>
            </div>

            <div
              className="rounded-xl border p-5"
              style={{
                backgroundColor: extendedColor.surface.default,
                borderColor: extendedColor.border.default,
              }}
            >
              <p
                className="font-inter-extra-bold text-sm"
                style={{ color: extendedColor.text.primary }}
              >
                Status
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {statusSamples.map((status) => (
                  <span
                    key={status.label}
                    className="rounded-full px-3 py-1 font-inter-regular text-xs"
                    style={{ backgroundColor: status.surface, color: status.color }}
                  >
                    {status.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="colors-heading">
          <div className="mb-5">
            <h2
              id="colors-heading"
              className="font-inter-bold text-xl"
              style={{ color: extendedColor.text.primary }}
            >
              Palet warna
            </h2>
            <p
              className="mt-1 font-inter-regular text-sm"
              style={{ color: extendedColor.text.secondary }}
            >
              Semua token semantik dari helper extendedColor.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {colorTokens.map(({ group, token, value }) => (
              <article key={`${group}/${token}`} className="min-w-0">
                <div
                  className="h-20 rounded-xl border"
                  style={{
                    backgroundColor: value,
                    borderColor: extendedColor.border.default,
                  }}
                  title={`${group}/${token}: ${value}`}
                />
                <p
                  className="mt-2 truncate font-inter-bold text-xs"
                  style={{ color: extendedColor.text.primary }}
                  title={`${group}/${token}`}
                >
                  {group}/{token}
                </p>
                <p
                  className="mt-1 font-inter-regular text-xs uppercase"
                  style={{ color: extendedColor.text.secondary }}
                >
                  {value}
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
