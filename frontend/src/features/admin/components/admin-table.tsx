import type { ReactNode } from "react";

import { extendedColor } from "@/utils/extendedColor";

const cellClass = "whitespace-nowrap px-3 py-2.5 text-left";

/** Simple read-only table for the admin pages. */
export function AdminTable({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] font-inter-regular text-xs">
        <thead style={{ backgroundColor: extendedColor.surface.subtle, color: extendedColor.text.secondary }}>
          <tr className="border-y" style={{ borderColor: extendedColor.border.default }}>
            {columns.map((column) => (
              <th key={column} className={cellClass}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody style={{ color: extendedColor.text.primary }}>
          {rows.map((row, index) => (
            <tr key={index} className="border-b" style={{ borderColor: extendedColor.border.default }}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className={cellClass}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
