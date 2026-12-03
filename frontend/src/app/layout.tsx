import type { Metadata } from "next";
import "./globals.css";
import { PageBackground } from "@/components/layout/page-background";
import {
  InterBold,
  InterExtraBold,
  InterRegular,
  IosevkaCharonMonoBold,
} from "@/utils/font";

export const metadata: Metadata = {
  title: "SiPinter",
  description: "Bantuan penilaian hasil tugas dan ujian mahasiswa.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body
        className={`${InterBold.variable} ${InterExtraBold.variable} ${InterRegular.variable} ${IosevkaCharonMonoBold.variable}`}
      >
        <PageBackground />
        <div className="relative z-10">{children}</div>
      </body>
    </html>
  );
}
