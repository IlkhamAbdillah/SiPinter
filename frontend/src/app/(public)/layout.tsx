import Image from "next/image";
import Link from "next/link";

import { extendedColor } from "@/utils/extendedColor";

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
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
      <header
        className="relative z-10 border-b"
        style={{
          backgroundColor: `color-mix(in srgb, ${extendedColor.background.canvas} 90%, transparent)`,
          borderColor: extendedColor.border.default,
        }}
      >
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link
            href="/"
            className="font-inter-bold text-xl"
            style={{ color: extendedColor.action.primary }}
          >
            SiPinter
          </Link>
          <div className="flex items-center gap-5 font-inter-regular text-sm">
            <Link href="/login" style={{ color: extendedColor.text.secondary }}>
              Masuk
            </Link>
            <Link href="/register" style={{ color: extendedColor.action.primary }}>
              Daftar
            </Link>
          </div>
        </nav>
      </header>
      {children}
    </>
  );
}
