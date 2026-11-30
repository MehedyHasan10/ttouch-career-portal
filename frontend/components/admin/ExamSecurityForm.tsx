"use client";

import type { ReactNode } from "react";
import type { ExamPolicy } from "@/components/exam/useExamGuards";

export type { ExamPolicy };

type ToggleKey = Exclude<keyof ExamPolicy, "maxViolations" | "warningMessage">;

const PROTECTIONS: { key: ToggleKey; label: string; hint: string }[] = [
  { key: "copyPasteProtection", label: "Copy & paste protection", hint: "Blocks copy, cut, paste, drag-and-drop and text selection of questions. Candidates type their answers." },
  { key: "contextMenuProtection", label: "Right-click & long-press protection", hint: "Disables the right-click menu and the mobile long-press copy/paste menu." },
  { key: "screenshotDeterrence", label: "Screenshot deterrence", hint: "Hides questions when the exam loses focus, blocks printing and records screenshot keys where the browser can see them. Browsers cannot block OS screenshots or screen recording." },
  { key: "watermark", label: "Candidate watermark", hint: "Shows the candidate's name, ID and the time faintly across the screen." },
  { key: "requireFullscreen", label: "Require full screen", hint: "On browsers that support it. iPhone Safari doesn't allow full screen; leaving the exam is still detected there." },
  { key: "detectTabSwitch", label: "Tab & app switching detection", hint: "Records switching tabs, windows or apps, and minimising the browser." },
];

const DEVICES: { key: ToggleKey; label: string }[] = [
  { key: "allowDesktop", label: "Desktop & laptop" },
  { key: "allowMobile", label: "Mobile phone" },
  { key: "allowTablet", label: "Tablet" },
];

function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-3.5 ${disabled ? "opacity-60" : "cursor-pointer hover:border-primary-200"}`}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-5 text-slate-500">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-5 w-5 shrink-0 accent-primary-600"
      />
    </label>
  );
}

/** Problems with a policy, or null when it can be saved. */
export function validatePolicy(p: ExamPolicy) {
  if (!p.allowDesktop && !p.allowMobile && !p.allowTablet) return "Allow at least one type of device";
  if (!Number.isInteger(p.maxViolations) || p.maxViolations < 0 || p.maxViolations > 50) return "Allowed violations must be between 0 and 50";
  if (!p.warningMessage.trim()) return "Enter a warning message";
  if (p.warningMessage.length > 1000) return "The warning message can be at most 1000 characters";
  return null;
}

export default function ExamSecurityForm({ value, onChange, disabled }: { value: ExamPolicy; onChange: (next: ExamPolicy) => void; disabled?: boolean }) {
  const set = <K extends keyof ExamPolicy>(key: K, v: ExamPolicy[K]) => onChange({ ...value, [key]: v });

  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Protections</h3>
        <div className="grid gap-2.5 lg:grid-cols-2">
          {PROTECTIONS.map((p) => (
            <Toggle key={p.key} label={p.label} hint={p.hint} checked={value[p.key]} disabled={disabled} onChange={(v) => set(p.key, v)} />
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Allowed devices</h3>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {DEVICES.map((d) => (
            <Toggle key={d.key} label={d.label} checked={value[d.key]} disabled={disabled} onChange={(v) => set(d.key, v)} />
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">Detected from the browser; a determined candidate can disguise their device.</p>
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Violations</h3>
          <label className="block rounded-xl border border-slate-200 p-3.5">
            <span className="block text-sm font-semibold text-slate-900">Allowed violations</span>
            <span className="mt-0.5 block text-xs text-slate-500">Leaving the exam, exiting full screen, screenshot keys and a second session count. Blocked copy/paste attempts are recorded but don&apos;t count.</span>
            <input
              type="number"
              min={0}
              max={50}
              disabled={disabled}
              value={Number.isFinite(value.maxViolations) ? value.maxViolations : ""}
              onChange={(e) => set("maxViolations", e.target.value === "" ? 0 : Number(e.target.value))}
              className="mt-2 h-10 w-28 rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
            />
          </label>
          <Toggle
            label="Submit automatically"
            hint={`Submits the exam on the violation after the allowed ${value.maxViolations}.`}
            checked={value.autoSubmit}
            disabled={disabled}
            onChange={(v) => set("autoSubmit", v)}
          />
        </div>
        <label className="block">
          <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">Warning message</span>
          <textarea
            rows={6}
            maxLength={1000}
            disabled={disabled}
            value={value.warningMessage}
            onChange={(e) => set("warningMessage", e.target.value)}
            className="w-full resize-y rounded-xl border border-slate-200 p-3.5 text-sm leading-6 text-slate-800 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
          />
          <span className="mt-1 block text-xs text-slate-500">Shown to the candidate each time a violation is recorded, with how many remain.</span>
        </label>
      </section>
    </div>
  );
}
