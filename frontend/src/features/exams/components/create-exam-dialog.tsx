"use client";

import { useRef, useState } from "react";
import { extendedColor } from "@/utils/extendedColor";
import { ExamForm } from "./exam-form";
import { CardHeading } from "./ui";

/** The "Tambah ujian" tile of the exam list; clicking it opens the create form in a modal dialog. */
export function CreateExamDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // A new key per opening gives the form fresh, empty fields.
  const [formKey, setFormKey] = useState(0);

  function open() {
    setFormKey((key) => key + 1);
    dialogRef.current?.showModal();
  }

  function close() {
    dialogRef.current?.close();
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-5 text-center transition-colors hover:bg-[var(--hover)]"
        style={
          {
            borderColor: extendedColor.action.primary,
            color: extendedColor.action.primary,
            "--hover": extendedColor.surface.subtle,
          } as React.CSSProperties
        }
      >
        <span
          aria-hidden="true"
          className="grid size-9 place-items-center rounded-full font-inter-bold text-xl"
          style={{ backgroundColor: extendedColor.status["warning-surface"] }}
        >
          +
        </span>
        <span className="font-inter-bold text-sm">Tambah ujian</span>
        <span className="font-inter-regular text-[11px]" style={{ color: extendedColor.text.secondary }}>
          Isi judul, kode, tanggal, dan format soal
        </span>
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="new-exam-heading"
        // Clicking the backdrop (the dialog element itself, outside its content) closes it.
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        className="m-auto w-[min(640px,calc(100vw-2rem))] rounded-2xl border p-0 shadow-xl backdrop:bg-black/40"
        style={{ backgroundColor: extendedColor.surface.default, borderColor: extendedColor.border.default }}
      >
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <CardHeading
              id="new-exam-heading"
              title="Tambah ujian"
              description="Template CSV kunci jawaban akan terunduh otomatis setelah ujian dibuat."
            />
            <button
              type="button"
              onClick={close}
              aria-label="Tutup"
              className="cursor-pointer rounded-lg px-2 font-inter-regular text-lg leading-none"
              style={{ color: extendedColor.text.secondary }}
            >
              ×
            </button>
          </div>
          <div className="mt-4">
            <ExamForm key={formKey} mode="create" onCancel={close} onCreated={close} />
          </div>
        </div>
      </dialog>
    </>
  );
}
