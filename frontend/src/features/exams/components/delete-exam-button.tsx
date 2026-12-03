"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/layout/Button";
import { apiClient } from "@/lib/api-client";
import { errorMessage } from "../messages";

export function DeleteExamButton({
  examId,
  examName,
}: {
  examId: number;
  examName: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function remove() {
    const confirmed = window.confirm(
      `Hapus ujian "${examName}"? Soal, kunci jawaban, lembar jawaban, nilai, dan semua file ujian ini ikut terhapus permanen.`,
    );
    if (!confirmed) return;
    setPending(true);
    try {
      await apiClient.delete(`/api/exams/${examId}`);
      router.push("/exams");
      router.refresh();
    } catch (caught) {
      window.alert(errorMessage(caught));
      setPending(false);
    }
  }

  return (
    <Button variant="secondary" size="sm" onClick={remove} disabled={pending}>
      {pending ? "Menghapus..." : "Hapus"}
    </Button>
  );
}
