"use client";

import { Button } from "@/components/layout/Button";
import { extendedColor } from "@/utils/extendedColor";

type ResultRow = {
  studentId: string;
  studentName: string;
  multipleChoice: number | null;
  essay: number | null;
  total: number | null;
  status: string;
};

export function ResultsActions({ examName, rows }: { examName: string; rows: ResultRow[] }) {
  const download = () => {
    const fields = ["No", "NIM", "Nama", "PG", "Essay", "Total", "Status"];
    const quote = (value: string | number | null) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const lines = [
      fields.map(quote).join(","),
      ...rows.map((row, index) =>
        [index + 1, row.studentId, row.studentName, row.multipleChoice, row.essay, row.total, row.status]
          .map(quote)
          .join(","),
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `rekap-${examName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "ujian"}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Button
      size="sm"
      onClick={download}
      disabled={rows.length === 0}
      className="h-10 rounded-xl px-4 text-xs"
      style={{ "--button-bg": extendedColor.action.primary } as React.CSSProperties}
    >
      Unduh hasil
    </Button>
  );
}
