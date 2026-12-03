"use client";

import { Button } from "@/components/layout/Button";

type Cell = string | number | null;

/**
 * Spreadsheet apps run cells starting with = + - @ (or a tab / carriage return) as formulas, so a
 * student name like `=HYPERLINK(...)` would execute when the lecturer opens the file. Text cells
 * get a leading apostrophe; numbers are written as they are.
 */
function csvCell(value: Cell): string {
  let text = value === null ? "" : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function ResultsActions({ examName, columns, rows }: { examName: string; columns: string[]; rows: Cell[][] }) {
  const download = () => {
    const lines = [
      ["No", ...columns].map(csvCell).join(","),
      ...rows.map((row, index) => [index + 1, ...row].map(csvCell).join(",")),
    ];
    // BOM so Excel reads the file as UTF-8.
    const blob = new Blob([`﻿${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `rekap-${examName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "ujian"}.csv`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    // Revoking right away can cancel the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <span className="text-xs">
      <Button onClick={download} disabled={rows.length === 0} className="h-10 rounded-xl px-4">
        Unduh hasil
      </Button>
    </span>
  );
}
