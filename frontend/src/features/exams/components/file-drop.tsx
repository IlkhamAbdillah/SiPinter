"use client";

import { type DragEvent, useId, useState } from "react";
import { extendedColor } from "@/utils/extendedColor";

/**
 * Click or drag a file onto the box. `onFile` receives exactly one file; with `multiple`,
 * `onFiles` receives every chosen file instead.
 */
export function FileDrop({
  accept,
  label,
  hint,
  disabled,
  progress,
  onFile,
  multiple,
  onFiles,
  className,
}: {
  accept: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  /** 0–1 while uploading, null otherwise. */
  progress: number | null;
  onFile?: (file: File) => void;
  multiple?: boolean;
  onFiles?: (files: File[]) => void;
  className?: string;
}) {
  function receive(list: FileList | null | undefined) {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    if (multiple && onFiles) onFiles(files);
    else onFile?.(files[0]!);
  }

  const inputId = useId();
  const [dragging, setDragging] = useState(false);

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    receive(event.dataTransfer.files);
  }

  return (
    <div className={`flex flex-col ${className ?? ""}`}>
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className="flex min-h-24 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-4 text-center transition-colors"
        style={{
          borderColor: dragging ? extendedColor.action.primary : extendedColor.border.default,
          backgroundColor: dragging ? extendedColor.surface.subtle : extendedColor.background.canvas,
          opacity: disabled ? 0.6 : 1,
          cursor: disabled ? "not-allowed" : "pointer",
        }}
      >
        <svg
          aria-hidden="true"
          className="size-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke={extendedColor.action.primary}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 16V4m0 0L8 8m4-4 4 4" />
          <path d="M5 14v5h14v-5" />
        </svg>
        <span className="font-inter-bold text-xs" style={{ color: extendedColor.text.primary }}>
          {label}
        </span>
        {hint && (
          <span className="font-inter-regular text-[11px]" style={{ color: extendedColor.text.secondary }}>
            {hint}
          </span>
        )}
      </label>
      <input
        id={inputId}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className="sr-only"
        onChange={(event) => {
          const files = event.target.files;
          receive(files);
          // Reset so choosing the same file again still triggers a change.
          event.target.value = "";
        }}
      />
      {progress !== null && (
        <div className="mt-2" aria-live="polite">
          <div
            className="h-1.5 overflow-hidden rounded-full"
            style={{ backgroundColor: extendedColor.surface.subtle }}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <div
              className="h-full rounded-full transition-[width]"
              style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: extendedColor.action.primary }}
            />
          </div>
          <p className="mt-1 font-inter-regular text-[11px]" style={{ color: extendedColor.text.secondary }}>
            {progress < 1 ? `Mengunggah ${Math.round(progress * 100)}%` : "Memproses file di server..."}
          </p>
        </div>
      )}
    </div>
  );
}
