import type { CSSProperties, ReactNode } from "react";
import { extendedColor } from "@/utils/extendedColor";

export function Card({
  children,
  className = "",
  labelledBy,
}: {
  children: ReactNode;
  className?: string;
  labelledBy?: string;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      className={`rounded-2xl border p-5 shadow-sm ${className}`}
      style={{ backgroundColor: extendedColor.surface.default, borderColor: extendedColor.border.default }}
    >
      {children}
    </section>
  );
}

export function CardHeading({ id, title, description }: { id?: string; title: string; description?: ReactNode }) {
  return (
    <div>
      <h2 id={id} className="font-inter-bold text-sm" style={{ color: extendedColor.text.primary }}>
        {title}
      </h2>
      {description && (
        <div className="mt-1 font-inter-regular text-xs leading-5" style={{ color: extendedColor.text.secondary }}>
          {description}
        </div>
      )}
    </div>
  );
}

export const inputClass =
  "mt-1 block w-full rounded-lg border px-3 py-2 font-inter-regular text-sm outline-none transition focus:ring-2";

export const inputStyle = {
  backgroundColor: extendedColor.surface.default,
  borderColor: extendedColor.border.default,
  color: extendedColor.text.primary,
  "--tw-ring-color": extendedColor.status["info-surface"],
} as CSSProperties;

export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <span className="font-inter-bold text-xs" style={{ color: extendedColor.text.primary }}>
      {children}
    </span>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1 font-inter-regular text-[11px] leading-4" style={{ color: extendedColor.text.secondary }}>
      {children}
    </p>
  );
}

type Tone = "info" | "success" | "warning" | "error" | "neutral";

const tones: Record<Tone, { bg: string; fg: string }> = {
  info: { bg: extendedColor.status["info-surface"], fg: extendedColor.status.info },
  success: { bg: extendedColor.status["success-surface"], fg: extendedColor.status.success },
  warning: { bg: extendedColor.status["warning-surface"], fg: extendedColor.status.warning },
  error: { bg: extendedColor.status["warning-surface"], fg: extendedColor.status.error },
  neutral: { bg: extendedColor.surface.subtle, fg: extendedColor.text.secondary },
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 font-inter-regular text-[11px]"
      style={{ backgroundColor: tones[tone].bg, color: tones[tone].fg }}
    >
      {children}
    </span>
  );
}

export function Alert({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className="rounded-lg px-3 py-2 font-inter-regular text-xs leading-5"
      style={{ backgroundColor: tones[tone].bg, color: tones[tone].fg }}
    >
      {children}
    </div>
  );
}

export function Code({ children }: { children: ReactNode }) {
  return (
    <code
      className="rounded px-1 py-0.5 font-iosevka-charon-mono-bold text-[11px]"
      style={{ backgroundColor: extendedColor.surface.subtle, color: extendedColor.action.primary }}
    >
      {children}
    </code>
  );
}

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

/** `YYYY-MM-DD` without time zone shifts. */
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return dateFormatter.format(new Date(Date.UTC(year!, month! - 1, day!)));
}

export function formatDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}

/** One tab of a tab bar (the parent holds `role="tablist"`). */
export function TabButton({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className="min-w-24 cursor-pointer rounded-lg px-4 py-2 font-inter-bold text-xs transition-colors"
      style={{
        color: active ? extendedColor.action.primary : extendedColor.text.secondary,
        backgroundColor: active ? extendedColor.status["warning-surface"] : "transparent",
      }}
    >
      {children}
    </button>
  );
}
