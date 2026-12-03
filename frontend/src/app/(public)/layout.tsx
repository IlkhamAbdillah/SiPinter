import Link from "next/link";

import { extendedColor } from "@/utils/extendedColor";

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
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
