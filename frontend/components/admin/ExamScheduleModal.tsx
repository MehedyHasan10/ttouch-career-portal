"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { CalendarClock, Loader2, Save } from "lucide-react";
import { patch } from "@/lib/api";
import Modal from "./Modal";

/** Value for a datetime-local input (local time, minutes). */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Problems with a start / entry-close pair, or null. */
export function scheduleProblem(start: string, closes: string) {
  const s = start ? new Date(start) : null;
  const c = closes ? new Date(closes) : null;
  if (s && Number.isNaN(s.getTime())) return "Enter a valid start time";
  if (c && Number.isNaN(c.getTime())) return "Enter a valid entry close time";
  if (c && c.getTime() <= Date.now()) return "Entry close time must be in the future";
  if (s && c && c <= s) return "Entry must close after the exam start time";
  return null;
}

const field =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50";

/** Changes when an existing exam opens and when entry closes. */
export default function ExamScheduleModal({
  exam,
  onClose,
  onSaved,
}: {
  exam: { id: string; title: string; examDate: string | null; entryClosesAt: string | null };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [start, setStart] = useState(toLocalInput(exam.examDate));
  const [closes, setCloses] = useState(toLocalInput(exam.entryClosesAt));
  const [saving, setSaving] = useState(false);

  async function save() {
    const problem = scheduleProblem(start, closes);
    if (problem) return toast.error(problem);
    setSaving(true);
    try {
      const r = await patch<{ updatedCandidates: number }>(`/admin/exams/${exam.id}/schedule`, {
        examDate: start ? new Date(start).toISOString() : null,
        entryClosesAt: closes ? new Date(closes).toISOString() : null,
      });
      toast.success(
        r.updatedCandidates
          ? `Schedule saved — ${r.updatedCandidates} invited candidate${r.updatedCandidates === 1 ? " was" : "s were"} notified`
          : "Schedule saved",
      );
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to save the schedule");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Exam schedule"
      subtitle={exam.title}
      onClose={onClose}
      locked={saving}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save schedule
          </button>
        </div>
      }
    >
      <div className="space-y-4 p-5 sm:p-6">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-700">Exam starts at</span>
          <input type="datetime-local" className={field} value={start} onChange={(e) => setStart(e.target.value)} />
          <span className="mt-1 block text-xs text-slate-500">Candidates can&apos;t start before this time. Leave empty to allow any time.</span>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-700">Last time to start (optional)</span>
          <input type="datetime-local" className={field} value={closes} min={start || undefined} onChange={(e) => setCloses(e.target.value)} />
          <span className="mt-1 block text-xs text-slate-500">
            After this, candidates who haven&apos;t started can&apos;t enter. Exams already in progress still finish. Leave empty to keep links open 7 days.
          </span>
        </label>
        <p className="flex items-start gap-2 rounded-xl bg-primary-50/70 p-3 text-xs leading-5 text-primary-800">
          <CalendarClock size={15} className="mt-0.5 shrink-0" />
          Invited candidates who haven&apos;t started yet get an in-app notice with the new schedule. Their exam links keep working.
        </p>
      </div>
    </Modal>
  );
}
