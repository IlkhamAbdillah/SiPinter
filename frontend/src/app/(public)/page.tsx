import Image from "next/image";
import Link from "next/link";

import { Button } from "@/components/layout/Button";
import { extendedColor } from "@/utils/extendedColor";

export default function HomePage() {
  return (
    <main
      className="min-h-[calc(100vh-65px)] px-5 py-8 sm:px-8 sm:py-12"
      style={{ backgroundColor: extendedColor.background.canvas }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 left-0 z-0 hidden w-[45vw] overflow-hidden lg:block"
      >
        <Image
          src="/images/back-wave.webp"
          alt=""
          fill
          priority
          className="object-contain object-left-bottom"
        />
        <Image
          src="/images/front-wave.webp"
          alt=""
          fill
          priority
          className="object-contain object-left-bottom"
        />
      </div>

      <section
        className="relative z-10 mx-auto grid min-h-[620px] overflow-hidden lg:grid-cols-2"
        style={{ borderColor: extendedColor.border.default }}
      >
        <div className="lg:col-start-2">
          <div
            className="flex h-full min-h-[420px] flex-col justify-center rounded-[28px] px-7 py-10 sm:px-10 lg:px-14"
            style={{ backgroundColor: extendedColor.action.primary }}
          >
            <h1
              className="mt-5 font-iosevka-charon-mono-bold text-4xl leading-tight sm:text-5xl text-center"
              style={{ color: extendedColor.auth.ivory }}
            >
              SiPinter
            </h1>
            <p
              className="mt-5 font-inter-regular text-center leading-7"
              style={{ color: extendedColor.auth.ivory }}
            >
              Kelola ujian, lembar jawaban, dan hasil penilaian mahasiswa dari
              satu ruang kerja.
            </p>

            <div className="mt-8 flex flex-col items-center gap-4">
              <form action="/login" method="get">
                <Button variant="auth" size="auth" type="submit">
                  Masuk
                </Button>
              </form>
              {/* <Link
                href="/register"
                className="font-inter-regular text-sm underline decoration-white/60 underline-offset-4"
                style={{ color: extendedColor.auth.ivory }}
              >
                Cara mendapatkan akun
              </Link> */}
            </div>

            <div
              className="flex justify-center mt-10 grid grid-cols-2 gap-3 border-t pt-6"
              style={{
                borderColor: `color-mix(in srgb, ${extendedColor.auth.ivory} 35%, transparent)`,
              }}
            >
              <div>
                <p
                  className="font-inter-extra-bold text-2xl"
                  style={{ color: extendedColor.auth.ivory }}
                >
                  12
                </p>
                <p
                  className="mt-1 font-inter-regular text-xs"
                  style={{ color: extendedColor.auth.ivory }}
                >
                  Ujian aktif
                </p>
              </div>
              <div>
                <p
                  className="font-inter-extra-bold text-2xl"
                  style={{ color: extendedColor.auth.ivory }}
                >
                  86%
                </p>
                <p
                  className="mt-1 font-inter-regular text-xs"
                  style={{ color: extendedColor.auth.ivory }}
                >
                  Lembar diperiksa
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
