"use client";

import { ShieldAlert } from "lucide-react";

type AttemptSecurity = { violationCount?: number; autoSubmitted?: boolean; submitReason?: string | null };

/** Violation count of an exam attempt; opens its activity report. */
export default function ViolationBadge({ attempt, onOpen }: { attempt: AttemptSecurity; onOpen: () => void }) {
  const count = attempt.violationCount ?? 0;
  const auto = attempt.autoSubmitted && attempt.submitReason !== "MANUAL";
  const tone = count ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100" : "border-slate-200 bg-white text-slate-600 hover:border-primary-200 hover:text-primary-700";

  return (
    <button
      type="button"
      onClick={onOpen}
      title="Open the activity report"
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${tone}`}
    >
      <ShieldAlert size={14} />
      {count ? `${count} violation${count === 1 ? "" : "s"}` : "Activity report"}
      {auto && (
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
          {attempt.submitReason === "VIOLATIONS" ? "Auto-submitted" : "Time out"}
        </span>
      )}
    </button>
  );
}
