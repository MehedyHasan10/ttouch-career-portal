"use client";

import { Clock3, Plus, Trash2 } from "lucide-react";
import {
  MAX_SHIFTS,
  SHIFT_PRESETS,
  formatShiftTime,
  newShiftId,
  type Shift,
} from "@/lib/shifts";

const input =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50";

export default function JobShiftsEditor({
  enabled,
  onEnabledChange,
  shifts,
  onChange,
  error,
}: {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  shifts: Shift[];
  onChange: (shifts: Shift[]) => void;
  error?: string;
}) {
  const update = (id: string, patch: Partial<Shift>) =>
    onChange(shifts.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  const used = new Set(shifts.map((s) => s.name.trim().toLowerCase()));
  const presets = SHIFT_PRESETS.filter((p) => !used.has(p.name.toLowerCase()));
  const full = shifts.length >= MAX_SHIFTS;

  function toggle() {
    const next = !enabled;
    onEnabledChange(next);
    // Start with one row so the admin has something to fill in.
    if (next && !shifts.length) onChange([{ id: newShiftId(), ...SHIFT_PRESETS[0] }]);
  }

  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="rounded-lg bg-primary-50 p-2 text-primary-700">
            <Clock3 size={18} />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-800">Work shifts</p>
            <p className="text-xs text-slate-500">
              Candidates must choose one of these shifts when applying.
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Enable shifts"
          onClick={toggle}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${enabled ? "bg-primary-600" : "bg-slate-300"}`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${enabled ? "left-[22px]" : "left-0.5"}`}
          />
        </button>
      </div>

      {enabled && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          {shifts.map((shift, index) => (
            <div
              key={shift.id}
              className="grid grid-cols-2 items-end gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_120px_120px_auto]"
            >
              <label className="col-span-2 block text-xs font-semibold text-slate-500 sm:col-span-1">
                Shift name
                <input
                  className={`${input} mt-1`}
                  value={shift.name}
                  maxLength={40}
                  placeholder={`e.g. ${SHIFT_PRESETS[index % SHIFT_PRESETS.length].name}`}
                  onChange={(e) => update(shift.id, { name: e.target.value })}
                />
              </label>
              <label className="block text-xs font-semibold text-slate-500">
                Start
                <input
                  type="time"
                  className={`${input} mt-1`}
                  value={shift.start}
                  onChange={(e) => update(shift.id, { start: e.target.value })}
                />
              </label>
              <label className="block text-xs font-semibold text-slate-500">
                End
                <input
                  type="time"
                  className={`${input} mt-1`}
                  value={shift.end}
                  onChange={(e) => update(shift.id, { end: e.target.value })}
                />
              </label>
              <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:justify-end">
                <span className="text-xs text-slate-500 sm:hidden">
                  {shift.start && shift.end ? formatShiftTime(shift) : ""}
                </span>
                <button
                  type="button"
                  onClick={() => onChange(shifts.filter((s) => s.id !== shift.id))}
                  aria-label={`Remove ${shift.name || "shift"}`}
                  title="Remove shift"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={full}
              onClick={() => onChange([...shifts, { id: newShiftId(), name: "", start: "09:00", end: "17:00" }])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-xs font-semibold text-primary-700 hover:bg-primary-100 disabled:opacity-50"
            >
              <Plus size={14} /> Add custom shift
            </button>
            {presets.map((preset) => (
              <button
                key={preset.name}
                type="button"
                disabled={full}
                onClick={() => onChange([...shifts, { id: newShiftId(), ...preset }])}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:border-primary-300 disabled:opacity-50"
              >
                + {preset.name} ({formatShiftTime(preset)})
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="mt-3 text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}
