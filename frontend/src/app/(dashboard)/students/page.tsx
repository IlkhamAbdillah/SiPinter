import { notFound } from "next/navigation";

import { type Student, StudentsManager } from "@/features/admin/components/students-manager";
import { getCurrentUser } from "@/features/auth/server/get-current-user";
import { serverGet } from "@/lib/server-api";
import { extendedColor } from "@/utils/extendedColor";

// Admins only. Hiding the page is navigation only; the API enforces the role itself.
export default async function StudentsPage() {
  const user = await getCurrentUser();
  if (user?.role !== "admin") notFound();
  const students = await serverGet<Student[]>("/api/students");

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header>
        <h1 className="font-inter-bold text-4xl" style={{ color: extendedColor.text.primary }}>
          Data Mahasiswa
        </h1>
        <p className="mt-1 font-inter-regular text-xs" style={{ color: extendedColor.text.secondary }}>
          Mahasiswa yang lembar jawabannya bisa diunggah.
        </p>
      </header>
      <StudentsManager students={students} />
    </div>
  );
}
