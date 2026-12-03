"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/layout/Button";
import { apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import { codeMessage, errorMessage } from "../messages";
import type { GradingOverview } from "../types/exam";
import { Alert, Badge, Card, CardHeading, FieldLabel, Hint, inputClass, inputStyle } from "./ui";

const POLL_MS = 4_000;
const DEFAULT_TRIAL = 3;

/**
 * "Penilaian otomatis": queues answer sheets for the AI (OCR + grading) and follows the queue.
 * The lecturer picks how many sheets to grade first, so a trial run costs little.
 */
export function GradingCard({
  examId,
  initial,
  isAdmin,
}: {
  examId: number;
  initial: GradingOverview;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [overview, setOverview] = useState(initial);
  const [regrade, setRegrade] = useState(false);
  const available = regrade ? overview.regradable : overview.needs_grading;
  const [count, setCount] = useState(String(Math.min(DEFAULT_TRIAL, Math.max(available, 1))));
  const [busy, setBusy] = useState<null | "start" | "cancel">(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const running = overview.queued + overview.processing;
  const lastFinished = useRef(overview.graded + overview.failed);

  // Server data changed (e.g. after an upload): start from it.
  useEffect(() => setOverview(initial), [initial]);

  // Follow the queue while sheets are waiting or being graded; refresh the page as each finishes.
  useEffect(() => {
    if (running === 0) return;
    const timer = setInterval(async () => {
      try {
        const next = await apiClient.get<GradingOverview>(`/api/exams/${examId}/grading`);
        setOverview(next);
        const finished = next.graded + next.failed;
        if (finished !== lastFinished.current || next.queued + next.processing === 0) {
          lastFinished.current = finished;
          router.refresh();
        }
      } catch {
        // Try again on the next tick.
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [examId, running, router]);

  const amount = Number(count);
  const validAmount = Number.isInteger(amount) && amount >= 1 && amount <= available;

  async function start(limit: number) {
    setError(null);
    setNotice(null);
    setBusy("start");
    try {
      const result = await apiClient.post<GradingOverview & { queued_now: number }>(
        `/api/exams/${examId}/grading`,
        { limit, regrade },
      );
      setOverview(result);
      setNotice(`${result.queued_now} lembar masuk antrean penilaian.`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    if (!window.confirm("Hentikan penilaian? Lembar yang sedang dinilai dibatalkan dan hasilnya dibuang; lembar di antrean dikeluarkan.")) return;
    setError(null);
    setBusy("cancel");
    try {
      const result = await apiClient.delete<GradingOverview & { cancelled: number }>(`/api/exams/${examId}/grading`);
      setOverview(result);
      setNotice(`Penilaian dihentikan untuk ${result.cancelled} lembar.`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  const blocked = overview.blocked_by ? codeMessage(overview.blocked_by) : null;
  const total = overview.not_graded + overview.queued + overview.processing + overview.graded + overview.failed;
  const progressDone = overview.graded + overview.failed;

  return (
    <Card labelledBy="grading-heading">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <CardHeading
          id="grading-heading"
          title="Penilaian otomatis (AI)"
          description="AI membaca tulisan tangan di lembar jawaban, lalu menilai. Pilihan ganda dinilai langsung dengan kunci jawaban; isian dan uraian dinilai AI. Hasilnya tetap perlu Anda periksa dan verifikasi."
        />
        {overview.provider && (
          <Badge tone="info">
            {overview.provider.provider} · {overview.provider.model}
          </Badge>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone="neutral">{overview.needs_grading} perlu dinilai</Badge>
        {overview.queued > 0 && <Badge tone="warning">{overview.queued} dalam antrean</Badge>}
        {overview.processing > 0 && <Badge tone="warning">{overview.processing} sedang dinilai</Badge>}
        <Badge tone="success">{overview.graded} selesai</Badge>
        {overview.failed > 0 && <Badge tone="error">{overview.failed} gagal</Badge>}
      </div>

      {running > 0 && (
        <div className="mt-3">
          <div
            className="h-1.5 overflow-hidden rounded-full"
            style={{ backgroundColor: extendedColor.border.default }}
            role="progressbar"
            aria-label="Progres penilaian"
            aria-valuenow={progressDone}
            aria-valuemin={0}
            aria-valuemax={total}
          >
            <div
              className="h-full animate-pulse rounded-full transition-all"
              style={{
                width: `${total === 0 ? 0 : (progressDone / total) * 100}%`,
                backgroundColor: extendedColor.action.primary,
              }}
            />
          </div>
          <Hint>
            AI sedang menilai {running} lembar. Halaman diperbarui otomatis; Anda boleh meninggalkan halaman ini.
          </Hint>
        </div>
      )}

      <div className="mt-3 space-y-2">
        {blocked && (
          <Alert tone="warning">
            {blocked}{" "}
            {isAdmin && overview.blocked_by?.startsWith("AI_PROVIDER") && (
              <Link href="/settings" className="underline">
                Buka Pengaturan
              </Link>
            )}
          </Alert>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        {notice && !error && <Alert tone="success">{notice}</Alert>}
      </div>

      {!blocked && (
        <form
          className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            if (validAmount) void start(amount);
          }}
        >
          <label className="block lg:w-56" htmlFor="grading-count">
            <FieldLabel>Jumlah lembar yang dinilai</FieldLabel>
            <input
              id="grading-count"
              type="number"
              min={1}
              max={Math.max(available, 1)}
              step={1}
              value={count}
              onChange={(event) => setCount(event.target.value)}
              disabled={available === 0}
              className={inputClass}
              style={inputStyle}
            />
            <Hint>
              dari {available} lembar {regrade ? "yang bisa dinilai (ulang)" : "yang perlu dinilai"}, urut NIM
            </Hint>
          </label>

          <label
            className="flex items-center gap-2 font-inter-regular text-xs lg:mb-6"
            style={{ color: extendedColor.text.primary }}
          >
            <input
              type="checkbox"
              checked={regrade}
              onChange={(event) => setRegrade(event.target.checked)}
              style={{ accentColor: extendedColor.action.primary }}
            />
            Nilai ulang juga yang sudah dinilai
          </label>

          {/* text-xs: globals.css sets `button { font: inherit }` outside a layer, which beats the Button's own size. */}
          <div className="flex flex-wrap gap-2 text-xs lg:mb-6 lg:ml-auto">
            <Button type="submit" variant="primary" disabled={busy !== null || !validAmount || available === 0}>
              {busy === "start" ? "Memasukkan antrean…" : `Nilai ${validAmount ? amount : ""} lembar`}
            </Button>
            {available > 1 && (
              <Button
                type="button"
                variant="secondary"
                disabled={busy !== null}
                onClick={() => {
                  if (window.confirm(`Nilai semua ${available} lembar dengan AI?`)) void start(available);
                }}
              >
                Nilai semua ({available})
              </Button>
            )}
            {running > 0 && (
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null}
                onClick={() => void cancel()}
                style={{ color: extendedColor.status.error }}
              >
                {busy === "cancel" ? "Menghentikan…" : "Hentikan penilaian"}
              </Button>
            )}
          </div>
        </form>
      )}
    </Card>
  );
}
