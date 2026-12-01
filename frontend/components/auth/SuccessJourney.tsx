import type { CSSProperties } from "react";
import { Award, Check, ClipboardCheck, FileCheck2, PartyPopper, Trophy, UserRound } from "lucide-react";

// Decorative animation for the register page's dark panel: a candidate moving
// from application to hired. The timing lives in app/globals.css (.sj-*); one
// 7-second loop, shown finished and still when reduced motion is preferred.

const STEPS = [
  { label: "Applied", icon: FileCheck2 },
  { label: "Shortlisted", icon: ClipboardCheck },
  { label: "Exam passed", icon: Award },
  { label: "Hired", icon: Trophy },
];

const STATUS = [
  { text: "Applied", tone: "bg-sky-400/15 text-sky-200" },
  { text: "Shortlisted", tone: "bg-primary-400/20 text-primary-200" },
  { text: "Exam passed", tone: "bg-violet-400/20 text-violet-200" },
  { text: "Hired!", tone: "bg-emerald-400/20 text-emerald-200" },
];

// Confetti from the trophy: offset (px), rotation and colour of each piece.
const CONFETTI: [number, number, number, string][] = [
  [-52, -40, -120, "bg-amber-400"],
  [-30, -60, 90, "bg-emerald-400"],
  [0, -66, 45, "bg-sky-400"],
  [26, -56, -60, "bg-rose-400"],
  [46, -34, 140, "bg-primary-400"],
  [50, -6, 200, "bg-amber-500"],
  [-56, -8, -200, "bg-violet-400"],
  [-38, 20, 80, "bg-sky-400"],
  [34, 22, -80, "bg-emerald-500"],
  [12, -46, 30, "bg-amber-400"],
];

export default function SuccessJourney() {
  return (
    <div className="success-journey relative" aria-hidden="true">
      <div className="sj-card rounded-2xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.05)] p-5 shadow-2xl shadow-black/30 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary-400 to-primary-600 text-white ring-4 ring-[rgba(255,255,255,0.08)]">
            <UserRound size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Your application</p>
            <p className="text-xs text-slate-400">Every step, tracked live</p>
          </div>
          <span className="relative ml-auto h-6 w-24 shrink-0">
            {STATUS.map(({ text, tone }, i) => (
              <span
                key={text}
                className={`sj-label sj-label-${i + 1} absolute inset-0 inline-flex items-center justify-center rounded-full text-[11px] font-bold ${tone}`}
              >
                {text}
              </span>
            ))}
          </span>
        </div>

        <div className="relative mt-6">
          {/* Track between the first and last step centres. */}
          <div className="absolute left-[12.5%] right-[12.5%] top-[18px] h-1 overflow-hidden rounded-full bg-[rgba(255,255,255,0.1)]">
            <div className="sj-fill h-full rounded-full bg-gradient-to-r from-primary-400 via-sky-400 to-emerald-400" />
          </div>
          <ol className="relative grid grid-cols-4">
            {STEPS.map(({ label, icon: Icon }, i) => {
              const last = i === STEPS.length - 1;
              return (
                <li key={label} className="flex flex-col items-center gap-2">
                  <span className="relative grid h-10 w-10 place-items-center rounded-full border border-[rgba(255,255,255,0.15)] bg-slate-900 text-slate-400">
                    <Icon size={17} />
                    {last && <span className="sj-ring absolute inset-0 rounded-full border-2 border-amber-400" />}
                    <span
                      className={`sj-done sj-done-${i + 1} absolute inset-0 grid place-items-center rounded-full shadow-lg ${
                        last ? "bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-amber-500/40" : "bg-emerald-500 text-white shadow-emerald-500/30"
                      }`}
                    >
                      {last ? <Trophy size={18} /> : <Check size={18} strokeWidth={3} />}
                    </span>
                    {last &&
                      CONFETTI.map(([x, y, r, color], n) => (
                        <span
                          key={n}
                          className={`sj-confetti absolute left-1/2 top-1/2 -ml-[3px] -mt-1 h-2 w-1.5 rounded-[2px] ${color}`}
                          style={{ "--x": `${x}px`, "--y": `${y}px`, "--r": `${r}deg` } as CSSProperties}
                        />
                      ))}
                  </span>
                  <span className="text-[11px] font-medium text-slate-300">{label}</span>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="sj-toast mt-5 flex items-center gap-2.5 rounded-xl border border-[rgba(52,211,153,0.25)] bg-[rgba(52,211,153,0.1)] px-3 py-2 text-xs text-emerald-100">
          <PartyPopper size={16} className="shrink-0 text-amber-400" />
          <span>
            <strong className="font-semibold text-white">Congratulations!</strong> You&apos;re hired — welcome to TTouch.
          </span>
        </div>
      </div>
    </div>
  );
}
