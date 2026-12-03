"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/layout/Button";
import { type CurrentUser, type Role, roleLabels } from "@/features/auth/types";
import { Alert, Badge, Card, CardHeading, FieldLabel, Hint, inputClass, inputStyle } from "@/features/exams/components/ui";
import { errorMessage } from "@/features/exams/messages";
import { apiClient } from "@/lib/api-client";

import { AdminTable } from "./admin-table";

/** "Kelola Akun": every lecturer/admin account, and a form to add one. */
export function UsersManager({ users }: { users: CurrentUser[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", role: "lecturer" as Role, password: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setCreated(null);
    if (form.password.length < 8) {
      setError("Password minimal 8 karakter.");
      return;
    }
    setSaving(true);
    try {
      const user = await apiClient.post<CurrentUser>("/api/users", form);
      setCreated(`Akun ${user.email} (${roleLabels[user.role]}) dibuat.`);
      setForm({ name: "", email: "", role: "lecturer", password: "" });
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="overflow-hidden p-0" labelledBy="users-heading">
        <div className="px-4 py-3">
          <CardHeading id="users-heading" title={`Daftar akun (${users.length})`} />
        </div>
        <AdminTable
          columns={["No", "Nama", "Email", "Peran"]}
          rows={users.map((user, index) => [
            index + 1,
            user.name,
            user.email,
            <Badge key="role" tone={user.role === "admin" ? "info" : "neutral"}>
              {roleLabels[user.role]}
            </Badge>,
          ])}
        />
      </Card>

      <Card labelledBy="new-user-heading">
        <CardHeading
          id="new-user-heading"
          title="Tambah akun"
          description="Dosen tidak bisa mendaftar sendiri; admin membuatkan akunnya."
        />
        <form onSubmit={submit} className="mt-3 space-y-3">
          <label className="block">
            <FieldLabel>Nama</FieldLabel>
            <input
              required
              maxLength={255}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              className={inputClass}
              style={inputStyle}
            />
          </label>
          <label className="block">
            <FieldLabel>Email</FieldLabel>
            <input
              required
              type="email"
              maxLength={255}
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              className={inputClass}
              style={inputStyle}
            />
          </label>
          <label className="block">
            <FieldLabel>Peran</FieldLabel>
            <select
              value={form.role}
              onChange={(event) => setForm({ ...form, role: event.target.value as Role })}
              className={inputClass}
              style={inputStyle}
            >
              <option value="lecturer">{roleLabels.lecturer}</option>
              <option value="admin">{roleLabels.admin}</option>
            </select>
          </label>
          <label className="block">
            <FieldLabel>Password awal</FieldLabel>
            <input
              required
              type="password"
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              className={inputClass}
              style={inputStyle}
            />
            <Hint>Minimal 8 karakter. Sampaikan ke pemilik akun lewat jalur yang aman.</Hint>
          </label>
          {error && <Alert tone="error">{error}</Alert>}
          {created && <Alert tone="success">{created}</Alert>}
          <div className="flex justify-end text-xs">
            <Button type="submit" disabled={saving}>
              {saving ? "Menyimpan…" : "Buat akun"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
