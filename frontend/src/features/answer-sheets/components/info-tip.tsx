import { Info } from "lucide-react";
import { extendedColor } from "@/utils/extendedColor";

/** Small "i" that shows the AI's reason for a score on hover or keyboard focus. */
export function InfoTip({ label, text }: { label: string; text: string }) {
  return (
    <span className="group relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label}
        className="inline-flex cursor-help items-center rounded-full outline-none focus-visible:ring-2"
        style={{ color: extendedColor.action.primary }}
      >
        <Info className="size-3.5" aria-hidden="true" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-20 mb-2 w-64 -translate-x-1/2 rounded-lg px-3 py-2 font-inter-regular text-[11px] leading-4 whitespace-normal opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
        style={{ backgroundColor: extendedColor.text.primary, color: extendedColor.surface.default }}
      >
        <span className="mb-0.5 block font-inter-bold">Alasan AI</span>
        {text}
      </span>
    </span>
  );
}
