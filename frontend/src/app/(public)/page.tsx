import Image from "next/image";
import Link from "next/link";
import { AtSign, Mail, Globe } from "lucide-react";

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
            <Image
              src="/images/logo.svg"
              alt="Logo SiPinter"
              width={180}
              height={180}
              className="mx-auto mt-10 mb-5"
            />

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
            <p
              className="mt-5 font-inter-regular text-center leading-7"
              style={{ color: extendedColor.auth.ivory }}
            >
              Permudah pengelolaan ujian dengan alur terpadu untuk soal, lembar
              jawaban, koreksi, dan rekapitulasi nilai.
            </p>
            <div className="mt-10 flex items-center justify-center gap-3">
              <div
                className="flex size-12 items-center justify-center rounded-full"
                style={{ backgroundColor: extendedColor.surface.accent }}
              >
                <AtSign style={{ color: extendedColor.surface.default }} />
              </div>
              <div
                className="flex size-12 items-center justify-center rounded-full"
                style={{ backgroundColor: extendedColor.surface.accent }}
              >
                <Mail style={{ color: extendedColor.surface.default }} />
              </div>
              <div
                className="flex size-12 items-center justify-center rounded-full"
                style={{ backgroundColor: extendedColor.surface.accent }}
              >
                <Globe style={{ color: extendedColor.surface.default }} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
