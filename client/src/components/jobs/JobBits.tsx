import type { ComponentType, ReactNode } from "react";
import { type MatchBreakdown, FIT_BAND_SHORT } from "@/lib/jobFeed";

/*
 * Small building blocks shared by the job card, the saved-job rows and the
 * detail sheet, so every surface uses the same chip, mark and fit display.
 */

type Tone = "neutral" | "brand" | "success" | "warn" | "highlight";

const TONES: Record<Tone, string> = {
  neutral: "bg-gray-50 border-gray-200 text-gray-700",
  brand: "bg-blue-50 border-blue-200 text-blue-700",
  success: "bg-emerald-50 border-emerald-200 text-emerald-800",
  warn: "bg-amber-50 border-amber-200 text-amber-800",
  highlight: "bg-indigo-50 border-indigo-200 text-indigo-700",
};

export function Chip({ tone = "neutral", icon: Icon, title, children }: {
  tone?: Tone;
  icon?: ComponentType<{ className?: string }>;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 h-6 px-2 rounded-md border text-xs font-medium whitespace-nowrap ${TONES[tone]}`}>
      {Icon && <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function CompanyMark({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  const dims = size === "sm" ? "w-10 h-10 text-sm" : "w-11 h-11 text-base";
  return (
    <span aria-hidden="true" className={`${dims} shrink-0 rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200/80 text-blue-600 font-display font-bold uppercase flex items-center justify-center`}>
      {(name || "?").trim().charAt(0)}
    </span>
  );
}

/**
 * The fit tile: blue-to-indigo gradient card, tabular percentage, meter bar.
 */
export function FitTile({ breakdown, onClick, size = "md" }: {
  breakdown: Pick<MatchBreakdown, "overall" | "band">;
  onClick?: () => void;
  size?: "md" | "lg";
}) {
  const { overall, band } = breakdown;
  const body = (
    <>
      <span className={`block font-mono font-semibold leading-none num ${size === "lg" ? "text-3xl" : "text-xl"}`}>
        {overall}<span className={`${size === "lg" ? "text-lg" : "text-sm"} text-white/75`}>%</span>
      </span>
      <span className="block mt-2 h-1 rounded-full bg-white/25 overflow-hidden" aria-hidden="true">
        <span className="block h-full rounded-full bg-white" style={{ width: `${Math.max(4, Math.min(100, overall))}%` }} />
      </span>
      <span className="block mt-1.5 text-xs font-medium text-white/90 leading-tight whitespace-nowrap">{FIT_BAND_SHORT[band]}</span>
    </>
  );
  const cls = `shrink-0 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white text-left shadow-sm ${size === "lg" ? "w-[112px] p-3" : "w-[84px] px-2.5 pt-2.5 pb-2"}`;
  if (!onClick) return <div className={cls} aria-label={`${overall}% fit, ${FIT_BAND_SHORT[band]}`}>{body}</div>;
  return (
    <button type="button" onClick={onClick} className={`${cls} hover:from-blue-500 hover:to-indigo-500 transition-colors`} aria-label={`${overall}% fit, ${FIT_BAND_SHORT[band]}. See why`}>
      {body}
    </button>
  );
}
