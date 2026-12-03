"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";

import { Button } from "@/components/layout/Button";
import { Alert, Card, CardHeading, FieldLabel, Hint, inputClass, inputStyle } from "@/features/exams/components/ui";
import { errorMessage } from "@/features/exams/messages";
import { apiClient } from "@/lib/api-client";

import { AdminTable } from "./admin-table";

export type Student = {
  student_id: string;
  name: string;
  study_program: string | null;
  enrollment_year: number | null;
};

const EMPTY = { student_id: "", name: "", email: "", study_program: "", enrollment_year: "" };

/** "Data Mahasiswa": the students answer sheets can belong to, and a form to add one. */
export function StudentsManager({ students }: { students: Student[] }) {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return students;
    return students.filter(
      (student) => student.student_id.toLowerCase().includes(needle) || student.name.toLowerCase().includes(needle),
    );
  }, [students, query]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setCreated(null);
    if (!/^[A-Za-z0-9]{1,30}$/.test(form.student_id.trim())) {
      setError("NIM hanya boleh berisi huruf dan angka (maks. 30), karena dipakai di nama file lembar jawaban.");
      return;
    }
    setSaving(true);
    try {
      const student = await apiClient.post<Student>("/api/students", {
        student_id: form.student_id.trim(),
        name: form.name,
        email: form.email,
        study_program: form.study_program || null,
        enrollment_year: form.enrollment_year ? Number(form.enrollment_year) : null,
      });
      setCreated(`${student.student_id} - ${student.name} ditambahkan.`);
      setForm(EMPTY);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  const field = (key: keyof typeof EMPTY, label: string, props: Record<string, unknown> = {}) => (
    <label className="block">
      <FieldLabel>{label}</FieldLabel>
      <input
        value={form[key]}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })}
        className={inputClass}
        style={inputStyle}
        {...props}
      />
    </label>
  );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="overflow-hidden p-0" labelledBy="students-heading">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <CardHeading id="students-heading" title={`Daftar mahasiswa (${students.length})`} />
          <input
            type="search"
            aria-label="Cari NIM atau nama"
            placeholder="Cari NIM atau nama"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="w-56 rounded-lg border px-3 py-2 font-inter-regular text-xs outline-none"
            style={inputStyle}
          />
        </div>
        <AdminTable
          columns={["NIM", "Nama", "Program studi", "Angkatan"]}
          rows={shown.map((student) => [
            student.student_id,
            student.name,
            student.study_program ?? "-",
            student.enrollment_year ?? "-",
          ])}
        />
      </Card>

      <Card labelledBy="new-student-heading">
        <CardHeading
          id="new-student-heading"
          title="Tambah mahasiswa"
          description="Mahasiswa tidak punya akun; datanya dipakai untuk mencocokkan lembar jawaban."
        />
        <form onSubmit={submit} className="mt-3 space-y-3">
          {field("student_id", "NIM", { required: true, maxLength: 30, pattern: "[A-Za-z0-9]{1,30}" })}
          {field("name", "Nama", { required: true, maxLength: 255 })}
          {field("email", "Email (opsional)", { type: "email", maxLength: 255 })}
          {field("study_program", "Program studi (opsional)", { maxLength: 100 })}
          {field("enrollment_year", "Angkatan (opsional)", { type: "number", min: 1950, max: 2100 })}
          <Hint>NIM harus sama persis dengan yang ditulis di nama file PDF lembar jawaban.</Hint>
          {error && <Alert tone="error">{error}</Alert>}
          {created && <Alert tone="success">{created}</Alert>}
          <div className="flex justify-end text-xs">
            <Button type="submit" disabled={saving}>
              {saving ? "Menyimpan…" : "Tambah mahasiswa"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
