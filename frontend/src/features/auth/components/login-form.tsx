"use client";

import { useRouter } from "next/navigation";
import { useState, type CSSProperties, type FormEvent } from "react";
import { Button } from "@/components/layout/Button";
import { ApiError, apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import type { Credentials } from "../schemas/auth";

function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Terjadi kesalahan. Silakan coba lagi.";
  switch (error.code) {
    case "INVALID_CREDENTIALS":
      return "Email atau kata sandi tidak sesuai.";
    case "TOO_MANY_REQUESTS":
      return "Terlalu banyak percobaan masuk. Coba lagi dalam beberapa menit.";
    case "VALIDATION_ERROR":
      return "Periksa kembali format email dan kata sandi.";
    case "NETWORK_ERROR":
      return error.message;
    default:
      return "Terjadi kesalahan pada server. Silakan coba lagi.";
  }
}

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inputStyle = {
    backgroundColor: extendedColor.auth.ivory,
    borderColor: extendedColor.border.default,
    color: extendedColor.text.primary,
    "--tw-ring-color": extendedColor.status.info,
  } as CSSProperties & { "--tw-ring-color": string };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials: Credentials = { email: String(form.get("email")), password: String(form.get("password")) };

    setPending(true);
    setError(null);
    try {
      await apiClient.post("/api/auth/login", credentials);
      router.replace("/dashboard");
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-7 space-y-3">
      <label className="block">
        <span
          className="font-iosevka-charon-mono-bold text-sm"
          style={{ color: extendedColor.auth.ivory }}
        >
          Email
        </span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          className="mt-1 block w-full rounded-lg border px-3 py-2.5 font-inter-regular text-sm outline-none transition focus:ring-2"
          style={inputStyle}
          placeholder="nama@kampus.ac.id"
        />
      </label>
      <label className="block">
        <span
          className="font-iosevka-charon-mono-bold text-sm"
          style={{ color: extendedColor.auth.ivory }}
        >
          Kata sandi
        </span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          className="mt-1 block w-full rounded-lg border px-3 py-2.5 font-inter-regular text-sm outline-none transition focus:ring-2"
          style={inputStyle}
          placeholder="Kata sandi"
        />
      </label>
      <div className="flex justify-center pt-1">
        <Button
          variant="auth"
          size="sm"
          type="submit"
          disabled={pending}
          className="w-full max-w-[200px]"
        >
          {pending ? "Memeriksa..." : "Masuk"}
        </Button>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg px-3 py-2 font-inter-regular text-sm"
          style={{
            backgroundColor: extendedColor.status["warning-surface"],
            color: extendedColor.status.error,
          }}
        >
          {error}
        </p>
      )}
    </form>
  );
}
