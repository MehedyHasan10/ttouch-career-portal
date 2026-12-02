"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { request } from "@/lib/api";
import PageHeader from "@/components/candidate/PageHeader";
import ApplicationList, { type CandidateApplication } from "@/components/candidate/ApplicationList";
import CvPreviewModal, { type PreviewableResume } from "@/components/CvPreviewModal";

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "ACTIVE", label: "In progress" },
  { key: "SHORTLISTED", label: "Shortlisted" },
  { key: "CLOSED", label: "Closed" },
] as const;

type Filter = (typeof FILTERS)[number]["key"];

function matchesFilter(status: string, filter: Filter) {
  if (filter === "ALL") return true;
  if (filter === "SHORTLISTED") return status === "SHORTLISTED";
  const closed = status === "REJECTED" || status === "HIRED" || status === "EXAM_FAILED";
  return filter === "CLOSED" ? closed : !closed;
}

export default function MyApplications() {
  const [applications, setApplications] = useState<CandidateApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [preview, setPreview] = useState<PreviewableResume | null>(null);

  useEffect(() => {
    request<CandidateApplication[]>("/applications/mine")
      .then(setApplications)
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load applications"))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(
    () => applications.filter((a) => matchesFilter(a.status, filter)),
    [applications, filter],
  );

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="My Applications"
        description="Track every job you've applied for and its current stage."
      />

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map(({ key, label }) => {
          const count = applications.filter((a) => matchesFilter(a.status, key)).length;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition ${
                filter === key
                  ? "bg-primary-700 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-primary-300"
              }`}
            >
              {label} ({loading ? "–" : count})
            </button>
          );
        })}
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <Loader2 size={17} className="animate-spin" /> Loading applications...
          </div>
        ) : error ? (
          <div className="flex items-center gap-2 p-6 text-sm text-rose-700">
            <AlertCircle size={17} /> {error}
          </div>
        ) : visible.length === 0 && applications.length > 0 ? (
          <p className="p-10 text-center text-sm text-slate-500">No applications in this category.</p>
        ) : (
          <ApplicationList applications={visible} onPreview={setPreview} detailed />
        )}
      </section>

      {preview && <CvPreviewModal resume={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
