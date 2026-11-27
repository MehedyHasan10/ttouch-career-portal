"use client";

import Link from "next/link";
import { BriefcaseBusiness, Clock3, Eye, GraduationCap } from "lucide-react";
import type { PreviewableResume } from "@/components/CvPreviewModal";

export type CandidateApplication = {
  id: string;
  status: string;
  createdAt: string;
  skills?: string[];
  lastDegree?: string | null;
  passingYear?: number | null;
  shift?: string | null;
  resume?: PreviewableResume | null;
  job: {
    id: string;
    title: string;
    department?: { name: string } | null;
  } | null;
};

export const IN_PROGRESS_STATUSES = ["APPLIED", "SHORTLISTED", "EXAM_INVITED", "EXAM_COMPLETED", "INTERVIEW"];

function statusClass(status: string) {
  if (status === "SHORTLISTED" || status === "HIRED") return "bg-emerald-50 text-emerald-700";
  if (status === "REJECTED") return "bg-rose-50 text-rose-700";
  if (status === "INTERVIEW" || status.startsWith("EXAM")) return "bg-amber-50 text-amber-700";
  return "bg-indigo-50 text-indigo-700";
}

export default function ApplicationList({
  applications,
  onPreview,
  detailed = false,
}: {
  applications: CandidateApplication[];
  onPreview: (resume: PreviewableResume) => void;
  detailed?: boolean;
}) {
  if (!applications.length) {
    return (
      <div className="px-6 py-14 text-center">
        <BriefcaseBusiness size={36} className="mx-auto text-slate-300" />
        <h3 className="mt-4 font-semibold text-slate-900">No applications yet</h3>
        <p className="mt-2 text-sm text-slate-500">Start exploring available opportunities.</p>
        <Link
          href="/jobs"
          className="mt-5 inline-flex rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Explore Jobs
        </Link>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-slate-100">
      {applications.map((application) => (
        <li
          key={application.id}
          className="flex flex-col gap-3 px-5 py-4 hover:bg-slate-50 sm:flex-row sm:items-start sm:justify-between sm:px-6"
        >
          <div className="min-w-0">
            {application.job ? (
              <Link
                href={`/jobs/${application.job.id}`}
                className="font-semibold text-slate-900 hover:text-indigo-700"
              >
                {application.job.title}
              </Link>
            ) : (
              <h3 className="font-semibold text-slate-900">Job no longer available</h3>
            )}

            <p className="mt-1 text-sm text-slate-500">
              {application.job?.department?.name ?? "Department unavailable"}
              {" · Applied "}
              {new Date(application.createdAt).toLocaleDateString("en-GB")}
            </p>

            {application.shift && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                <Clock3 size={13} />
                Shift: {application.shift}
              </p>
            )}

            {detailed && application.lastDegree && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                <GraduationCap size={13} />
                {[application.lastDegree, application.passingYear].filter(Boolean).join(" · ")}
              </p>
            )}

            {detailed && application.skills && application.skills.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {application.skills.map((skill) => (
                  <span key={skill} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                    {skill}
                  </span>
                ))}
              </div>
            )}

            {application.resume && (
              <button
                type="button"
                onClick={() => onPreview(application.resume!)}
                className="mt-2 inline-flex max-w-full items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:underline"
              >
                <Eye size={13} className="shrink-0" />
                <span className="truncate">CV: {application.resume.originalName}</span>
              </button>
            )}
          </div>

          <span
            className={`self-start whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold ${statusClass(application.status)}`}
          >
            {application.status.replaceAll("_", " ")}
          </span>
        </li>
      ))}
    </ul>
  );
}
