"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Clock3,
  ExternalLink,
  Pencil,
  X,
} from "lucide-react";
import { Status, type Item } from "@/components/admin/ui";
import { formatShift, readShifts } from "@/lib/shifts";

/** Shows a job post the way candidates will see it, including drafts. */
export default function JobPreviewModal({
  job,
  departmentName,
  onClose,
  onEdit,
}: {
  job: Item;
  departmentName: string;
  onClose: () => void;
  onEdit: () => void;
}) {
  const shifts = readShifts(job.shifts);
  const deadline = new Date(String(job.deadline));
  const isLive = job.status === "PUBLISHED" && deadline.getTime() > Date.now();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center sm:p-6" role="presentation">
      <button
        type="button"
        aria-label="Close preview"
        className="absolute inset-0 bg-slate-950/70"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Preview of ${job.title}`}
        className="relative z-10 flex h-full w-full max-w-4xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <div className="flex items-center gap-2">
            <p className="text-sm font-bold text-slate-900">Job preview</p>
            <Status value={String(job.status)} />
          </div>
          <div className="flex items-center gap-1">
            {isLive && (
              <a
                href={`/jobs/${job.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <ExternalLink size={15} /> <span className="hidden sm:inline">Open live page</span>
              </a>
            )}
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              <Pencil size={15} /> <span className="hidden sm:inline">Edit</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {!isLive && (
            <p className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-800">
              Candidates can&apos;t see this job right now
              {job.status !== "PUBLISHED" ? ` (status: ${String(job.status).toLowerCase()})` : " (deadline has passed)"}.
            </p>
          )}

          <section className="bg-slate-950 px-6 py-7 text-white">
            <div className="flex items-center gap-2 text-sm text-indigo-300">
              <Building2 size={16} />
              {departmentName}
            </div>
            <h2 className="mt-3 text-2xl font-bold md:text-3xl">{String(job.title)}</h2>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-sm">
                <BriefcaseBusiness size={15} />
                {job.employmentType || "Full Time"}
              </span>
              <span className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-sm">
                <CalendarDays size={15} />
                Deadline: {Number.isNaN(deadline.getTime()) ? "—" : deadline.toLocaleDateString("en-GB")}
              </span>
            </div>
            {(job.salaryMin != null || job.salaryMax != null) && (
              <p className="mt-4 text-sm text-slate-300">
                Salary:{" "}
                {job.salaryMin != null ? `${Number(job.salaryMin).toLocaleString()} BDT` : "Negotiable"}
                {job.salaryMax != null ? ` – ${Number(job.salaryMax).toLocaleString()} BDT` : ""}
              </p>
            )}
            {shifts.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Clock3 size={15} className="text-indigo-300" />
                {shifts.map((shift) => (
                  <span key={shift.id} className="rounded-lg bg-indigo-500/20 px-2.5 py-1 text-xs font-medium text-indigo-100">
                    {formatShift(shift)}
                  </span>
                ))}
              </div>
            )}
          </section>

          <div className="space-y-6 p-6">
            <section>
              <h3 className="text-lg font-bold text-slate-900">Job Description</h3>
              <div
                className="prose prose-slate mt-3 max-w-none break-words text-sm"
                dangerouslySetInnerHTML={{ __html: String(job.description || "") }}
              />
            </section>
            {job.requirements && (
              <section className="border-t border-slate-100 pt-5">
                <h3 className="text-lg font-bold text-slate-900">Requirements</h3>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                  {String(job.requirements)}
                </p>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
