"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/layout/Button";
import { apiClient } from "@/lib/api-client";
import { extendedColor } from "@/utils/extendedColor";
import { codeMessage, errorMessage, gradingErrorMessage } from "../messages";
import type { GradingOverview } from "../types/exam";
import { Alert, Badge, Card, CardHeading, Hint } from "./ui";

const POLL_MS = 4_000;

/**
 * "Penilaian otomatis": queues answer sheets for the AI (OCR + grading) and follows the queue.
 * The lecturer ticks the students to grade in the student list (a few first, for a trial).
 */
export function GradingCard({
  examId,
  initial,
  isAdmin,
  selectedIds,
  onQueued,
}: {
  examId: number;
  initial: GradingOverview;
  isAdmin: boolean;
  selectedIds: number[];
  onQueued: () => void;
}) {
  const router = useRouter();
  const [overview, setOverview] = useState(initial);
  const [busy, setBusy] = useState<null | "start" | "cancel">(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(true);

  const running = overview.queued + overview.processing;
  const lastFinished = useRef(overview.graded + overview.failed);

  // Server data changed (e.g. after an upload): start from it.
  useEffect(() => setOverview(initial), [initial]);

  // Follow the queue while sheets are waiting or being graded; refresh the page as each finishes.
  useEffect(() => {
    if (running === 0) return;
    const timer = setInterval(async () => {
      try {
        const next = await apiClient.get<GradingOverview>(
          `/api/exams/${examId}/grading`,
        );
        setOverview(next);
        const finished = next.graded + next.failed;
        if (
          finished !== lastFinished.current ||
          next.queued + next.processing === 0
        ) {
          lastFinished.current = finished;
          router.refresh();
        }
      } catch {
        // Try again on the next tick.
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [examId, running, router]);

  async function start(body: { sheet_ids?: number[] }) {
    setError(null);
    setNotice(null);
    setBusy("start");
    try {
      const result = await apiClient.post<
        GradingOverview & { queued_now: number }
      >(`/api/exams/${examId}/grading`, body);
      setOverview(result);
      onQueued();
      setNotice(`${result.queued_now} lembar masuk antrean penilaian.`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    if (
      !window.confirm(
        "Hentikan penilaian? Lembar yang sedang dinilai dibatalkan dan hasilnya dibuang; lembar di antrean dikeluarkan.",
      )
    )
      return;
    setError(null);
    setBusy("cancel");
    try {
      const result = await apiClient.delete<
        GradingOverview & { cancelled: number }
      >(`/api/exams/${examId}/grading`);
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
  const total =
    overview.not_graded +
    overview.queued +
    overview.processing +
    overview.graded +
    overview.failed;
  const progressDone = overview.graded + overview.failed;

  return (
    <Card labelledBy="grading-heading">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <CardHeading id="grading-heading" title="Penilaian otomatis (AI)" />
        {overview.provider && (
          <Badge tone="info">
            {overview.provider.provider} · {overview.provider.model}
          </Badge>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone="neutral">{overview.needs_grading} perlu dinilai</Badge>
        {overview.queued > 0 && (
          <Badge tone="warning">{overview.queued} dalam antrean</Badge>
        )}
        {overview.processing > 0 && (
          <Badge tone="warning">{overview.processing} sedang dinilai</Badge>
        )}
        <Badge tone="success">{overview.graded} selesai</Badge>
        {overview.failed > 0 && (
          <Badge tone="error">{overview.failed} gagal</Badge>
        )}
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
            AI sedang menilai {running} lembar. Halaman diperbarui otomatis;
            Anda boleh meninggalkan halaman ini.
          </Hint>
        </div>
      )}

      {overview.progress.length > 0 && (
        <div className="mt-3">
          {/* text-[11px] wrapper: globals.css sets `button { font: inherit }`. */}
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <p
              className="font-inter-bold"
              style={{ color: extendedColor.text.primary }}
            >
              Log progres
            </p>
            <button
              type="button"
              onClick={() => setShowLog((shown) => !shown)}
              aria-expanded={showLog}
              aria-controls="grading-log"
              className="cursor-pointer font-inter-regular underline-offset-2 hover:underline"
              style={{ color: extendedColor.action.primary }}
            >
              {showLog
                ? "Sembunyikan log"
                : `Tampilkan log (${overview.progress.length})`}
            </button>
          </div>
          {showLog && (
            <ol
              id="grading-log"
              className="mt-1.5 max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2.5 font-inter-regular text-[11px] leading-5"
              style={{
                borderColor: extendedColor.border.default,
                backgroundColor: extendedColor.surface.subtle,
              }}
              aria-live="polite"
            >
              {overview.progress.map((entry, index) => (
                <li
                  key={`${entry.at}-${index}`}
                  style={{
                    color:
                      entry.tone === "success"
                        ? extendedColor.status.success
                        : entry.tone === "error"
                          ? extendedColor.status.error
                          : extendedColor.text.secondary,
                  }}
                >
                  <span style={{ color: extendedColor.text.secondary }}>
                    {new Date(entry.at).toLocaleTimeString("id-ID", {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>{" "}
                  <span
                    className="font-iosevka-charon-mono-bold"
                    style={{ color: extendedColor.text.primary }}
                  >
                    {entry.student_id}
                  </span>{" "}
                  {entry.message}
                  {entry.code &&
                    entry.code !== "AI_CANCELLED" &&
                    ` ${gradingErrorMessage(entry.code)}`}
                </li>
              ))}
            </ol>
          )}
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
        // text-xs: globals.css sets `button { font: inherit }` outside a layer, which beats the Button's own size.
        <div className="mt-4 flex flex-col gap-3 text-xs lg:flex-row lg:items-center">
          <p
            className="font-inter-regular"
            style={{ color: extendedColor.text.secondary }}
          >
            {selectedIds.length > 0
              ? `${selectedIds.length} mahasiswa dipilih. Lembar yang sudah punya nilai akan dinilai ulang.`
              : "Centang mahasiswa di daftar di bawah untuk memilih lembar yang dinilai AI."}
          </p>
          <div className="flex flex-wrap gap-2 lg:ml-auto">
            <Button
              type="button"
              variant="primary"
              disabled={busy !== null || selectedIds.length === 0}
              onClick={() => void start({ sheet_ids: selectedIds })}
            >
              {busy === "start"
                ? "Memasukkan antrean…"
                : `Nilai ${selectedIds.length || ""} lembar terpilih`}
            </Button>
            {overview.needs_grading > 0 && (
              <Button
                type="button"
                variant="secondary"
                disabled={busy !== null}
                onClick={() => {
                  if (
                    window.confirm(
                      `Nilai semua ${overview.needs_grading} lembar yang belum dinilai dengan AI?`,
                    )
                  )
                    void start({});
                }}
              >
                Nilai semua yang belum dinilai ({overview.needs_grading})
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
        </div>
      )}
    </Card>
  );
}
