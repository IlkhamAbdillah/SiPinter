"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import type { AnswerSheet } from "@/features/exams/types/exam";

const REFRESH_MS = 4_000;

export const isGrading = (sheet: Pick<AnswerSheet, "grading_status">) =>
  sheet.grading_status === "queued" || sheet.grading_status === "running";

/** Reloads the page data while a background grading job is open. */
export function useGradingRefresh(active: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [active, router]);
}
