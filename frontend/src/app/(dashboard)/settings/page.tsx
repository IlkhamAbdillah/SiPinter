import { notFound } from "next/navigation";

import { getCurrentUser } from "@/features/auth/server/get-current-user";
import { SettingsTabs } from "@/features/settings/components/settings-tabs";
import type { AiSettings } from "@/features/settings/types";
import { serverGet } from "@/lib/server-api";
import { extendedColor } from "@/utils/extendedColor";

// Admins only. Hiding the page is navigation only; the API enforces the role itself.
export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (user?.role !== "admin") notFound();

  const ai = await serverGet<AiSettings>("/api/settings/ai");

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header>
        <h1 className="font-inter-regular text-2xl" style={{ color: extendedColor.text.primary }}>
          Pengaturan
        </h1>
        <p className="mt-1 font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
          Khusus admin: provider AI untuk penilaian otomatis dan tes konektivitas seluruh layanan.
        </p>
      </header>
      <SettingsTabs ai={ai} />
    </div>
  );
}
