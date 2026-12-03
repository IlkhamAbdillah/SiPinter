import { notFound } from "next/navigation";

import { UsersManager } from "@/features/admin/components/users-manager";
import { getCurrentUser } from "@/features/auth/server/get-current-user";
import type { CurrentUser } from "@/features/auth/types";
import { serverGet } from "@/lib/server-api";
import { extendedColor } from "@/utils/extendedColor";

// Admins only. Hiding the page is navigation only; the API enforces the role itself.
export default async function UsersPage() {
  const user = await getCurrentUser();
  if (user?.role !== "admin") notFound();
  const users = await serverGet<CurrentUser[]>("/api/users");

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header>
        <h1 className="font-inter-bold text-4xl" style={{ color: extendedColor.text.primary }}>
          Kelola Akun
        </h1>
        <p className="mt-1 font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
          Akun dosen dan admin yang bisa masuk ke SiPinter.
        </p>
      </header>
      <UsersManager users={users} />
    </div>
  );
}
