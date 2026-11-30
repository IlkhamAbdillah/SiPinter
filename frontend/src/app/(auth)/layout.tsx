import Image from "next/image";

import { extendedColor } from "@/utils/extendedColor";

export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <main
      className="min-h-screen px-5 py-8 sm:px-8 sm:py-12"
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

      <section className="relative z-10 mx-auto grid min-h-[620px] max-w-6xl lg:grid-cols-2">
        <div className="hidden lg:block" />
        <div className="p-4 sm:p-6 lg:p-8">
          <div
            className="flex h-full min-h-[420px] flex-col justify-center rounded-[28px] px-7 py-10 sm:px-10 lg:px-14"
            style={{ backgroundColor: extendedColor.action.primary }}
          >
            {children}
          </div>
        </div>
      </section>
    </main>
  );
}
