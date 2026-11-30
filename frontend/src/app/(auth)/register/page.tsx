import { Button } from "@/components/layout/Button";
import { extendedColor } from "@/utils/extendedColor";

export default function RegisterPage() {
  return (
    <>
      <h1
        className="text-center font-iosevka-charon-mono-bold text-3xl leading-tight sm:text-4xl"
        style={{ color: extendedColor.auth.ivory }}
      >
        Mendapatkan akun
      </h1>
      <p
        className="mt-4 text-center font-inter-regular text-sm leading-6"
        style={{ color: extendedColor.auth.ivory }}
      >
        Akun SiPinter untuk dosen dibuat oleh admin. Hubungi admin program studi Anda untuk mendapatkan akun.
      </p>
      <form action="/login" method="get" className="mt-7 flex justify-center">
        <Button variant="auth" size="sm" type="submit" className="w-full max-w-[200px]">
          Masuk
        </Button>
      </form>
    </>
  );
}
