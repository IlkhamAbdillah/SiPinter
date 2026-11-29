import Link from "next/link";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/features/auth/server/get-current-user";
import { LoginForm } from "@/features/auth/components/login-form";
import { extendedColor } from "@/utils/extendedColor";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <>
      <h1
        className="text-center font-iosevka-charon-mono-bold text-3xl leading-tight sm:text-4xl"
        style={{ color: extendedColor.auth.ivory }}
      >
        Login to Continue
      </h1>
      <p
        className="mt-3 text-center font-inter-regular text-sm leading-6"
        style={{ color: extendedColor.auth.ivory }}
      >
        Masuk untuk mengelola ujian dan penilaian.
      </p>

      <LoginForm />

      <p className="mt-5 text-center font-inter-regular text-xs">
        <Link
          href="/"
          className="underline decoration-white/60 underline-offset-4"
          style={{ color: extendedColor.auth.ivory }}
        >
          Kembali ke beranda
        </Link>
      </p>
    </>
  );
}
