"use client";

import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { CalendarCheck2, FilterX, Loader2, Search, Trophy } from "lucide-react";
import { mediaUrl, request } from "@/lib/api";
import { statusTone } from "@/lib/statusColors";
import Modal from "./Modal";
import Pagination from "./Pagination";
import { toQuery, useDebouncedValue, usePagedList } from "./usePagedList";

/** A candidate picked for an interview (order decides time slots). */
export type SelectedCandidate = { id: string; name: string; email: string; job: string };

type Candidate = {
  id: string;
  createdAt: string;
  status: string;
  user: { id: string; name: string; email: string; imageUrl: string | null };
  job: { id: string; title: string };
  department: { id: string; name: string } | null;
  exam: { id: string; title: string; score: number; passMark: number; totalMarks: number } | null;
  upcomingInterview: { id: string; scheduledAt: string } | null;
};

const STATUS_LABELS: Record<string, string> = {
  APPLIED: "Applied",
  SHORTLISTED: "Shortlisted",
  EXAM_INVITED: "Exam invited",
  EXAM_COMPLETED: "Exam completed",
  EXAM_PASSED: "Exam passed",
  EXAM_FAILED: "Exam failed",
  INTERVIEW: "Interview",
  REJECTED: "Rejected",
  HIRED: "Hired",
};

const emptyFilters = {
  search: "",
  show: "PASSED",
  examId: "",
  departmentId: "",
  jobId: "",
  status: "",
  scheduled: "",
  sort: "createdAt:desc",
};

const field =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100";
const caption = "mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500";
const secondary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";

const when = (value: string) =>
  new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

const toSelected = (c: Candidate): SelectedCandidate => ({ id: c.id, name: c.user.name, email: c.user.email, job: c.job.title });

/**
 * Chooses candidates for interviews — by default those who passed an exam.
 * Candidates with an upcoming interview can't be selected again.
 */
export default function InterviewCandidatesModal({
  selected,
  onChange,
  onClose,
}: {
  selected: SelectedCandidate[];
  onChange: (next: SelectedCandidate[]) => void;
  onClose: () => void;
}) {
  const [filters, setFilters] = useState(emptyFilters);
  const [exams, setExams] = useState<{ id: string; title: string }[]>([]);
  const [jobs, setJobs] = useState<{ id: string; title: string; departmentId?: string }[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [selectingAll, setSelectingAll] = useState(false);
  const search = useDebouncedValue(filters.search, 300);
  const [sort, order] = filters.sort.split(":");

  useEffect(() => {
    void request<{ items: { id: string; title: string }[] }>("/admin/exams?page=1&pageSize=500&sort=title&order=asc")
      .then((r) => setExams(r.items))
      .catch(() => setExams([]));
    void request<{ id: string; title: string; departmentId?: string }[]>("/jobs?all=true").then(setJobs).catch(() => setJobs([]));
    void request<{ id: string; name: string }[]>("/departments").then(setDepartments).catch(() => setDepartments([]));
  }, []);

  const query = {
    search,
    show: filters.show,
    examId: filters.examId,
    departmentId: filters.departmentId,
    jobId: filters.jobId,
    status: filters.status,
    scheduled: filters.scheduled,
  };
  const list = usePagedList<Candidate>("/admin/interviews/candidates", { ...query, sort, order }, { pageSize: 10 });

  const selectedIds = useMemo(() => new Set(selected.map((s) => s.id)), [selected]);
  const visibleJobs = jobs.filter((j) => !filters.departmentId || j.departmentId === filters.departmentId);
  const selectable = list.items.filter((c) => !c.upcomingInterview);
  const pageAllSelected = selectable.length > 0 && selectable.every((c) => selectedIds.has(c.id));
  const hasFilters = JSON.stringify({ ...filters, sort: "" }) !== JSON.stringify({ ...emptyFilters, sort: "" });

  const setFilter = (key: keyof typeof emptyFilters, value: string) =>
    setFilters((prev) => ({ ...prev, [key]: value, ...(key === "departmentId" ? { jobId: "" } : {}) }));

  function toggle(candidate: Candidate) {
    onChange(
      selectedIds.has(candidate.id)
        ? selected.filter((s) => s.id !== candidate.id)
        : [...selected, toSelected(candidate)],
    );
  }

  function togglePage() {
    if (pageAllSelected) {
      const pageIds = new Set(selectable.map((c) => c.id));
      onChange(selected.filter((s) => !pageIds.has(s.id)));
    } else {
      onChange([...selected, ...selectable.filter((c) => !selectedIds.has(c.id)).map(toSelected)]);
    }
  }

  async function selectAllMatching() {
    setSelectingAll(true);
    try {
      const { items, truncated } = await request<{ items: SelectedCandidate[]; truncated: boolean }>(
        `/admin/interviews/candidates/ids?${toQuery(query)}`,
      );
      onChange([...selected, ...items.filter((i) => !selectedIds.has(i.id))]);
      if (truncated) toast("Only the first 500 matching candidates were selected.", { icon: "⚠️" });
      else toast.success(`${items.length} matching candidate${items.length === 1 ? "" : "s"} selected`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to select candidates");
    } finally {
      setSelectingAll(false);
    }
  }

  return (
    <Modal
      size="xl"
      title="Select candidates for interview"
      subtitle="Candidates who passed an exam are shown first. Selection order sets the interview time slots."
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            <strong className="text-slate-900">{selected.length}</strong> candidate{selected.length === 1 ? "" : "s"} selected
            {selected.length > 0 && (
              <button type="button" onClick={() => onChange([])} className="ml-2 text-xs font-semibold text-primary-700 hover:underline">
                Clear
              </button>
            )}
          </p>
          <button type="button" onClick={onClose} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700">
            Done
          </button>
        </div>
      }
    >
      <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <label className="sm:col-span-2">
          <span className={caption}>Search</span>
          <span className="relative block">
            <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
            <input value={filters.search} onChange={(e) => setFilter("search", e.target.value)} placeholder="Candidate name, email or position" className={`${field} pl-9`} />
          </span>
        </label>
        <label>
          <span className={caption}>Candidates</span>
          <select className={field} value={filters.show} onChange={(e) => setFilter("show", e.target.value)}>
            <option value="PASSED">Passed an exam</option>
            <option value="ANY">All applications</option>
          </select>
        </label>
        <label>
          <span className={caption}>Exam passed</span>
          <select className={field} value={filters.examId} onChange={(e) => setFilter("examId", e.target.value)}>
            <option value="">Any exam</option>
            {exams.map((e) => (
              <option key={e.id} value={e.id}>{e.title}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>Department</span>
          <select className={field} value={filters.departmentId} onChange={(e) => setFilter("departmentId", e.target.value)}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>Position</span>
          <select className={field} value={filters.jobId} onChange={(e) => setFilter("jobId", e.target.value)}>
            <option value="">All positions</option>
            {visibleJobs.map((j) => (
              <option key={j.id} value={j.id}>{j.title}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>Application status</span>
          <select className={field} value={filters.status} onChange={(e) => setFilter("status", e.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={caption}>Interview</span>
          <select className={field} value={filters.scheduled} onChange={(e) => setFilter("scheduled", e.target.value)}>
            <option value="">Any</option>
            <option value="NO">Not scheduled yet</option>
            <option value="YES">Already scheduled</option>
          </select>
        </label>
        <label>
          <span className={caption}>Sort by</span>
          <select className={field} value={filters.sort} onChange={(e) => setFilter("sort", e.target.value)}>
            <option value="createdAt:desc">Newest applications</option>
            <option value="createdAt:asc">Oldest applications</option>
            <option value="name:asc">Name A–Z</option>
            <option value="job:asc">Position A–Z</option>
          </select>
        </label>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
          <button type="button" className={secondary} disabled={!hasFilters} onClick={() => setFilters(emptyFilters)}>
            <FilterX size={16} /> Clear filters
          </button>
          <button type="button" className={secondary} disabled={!list.total || selectingAll} onClick={() => void selectAllMatching()}>
            {selectingAll && <Loader2 size={16} className="animate-spin" />}
            Select all {list.total.toLocaleString()} matching
          </button>
        </div>
      </div>

      {list.error && <p className="mx-6 mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}

      <div className="overflow-x-auto">
        <table className={`w-full min-w-[960px] text-left text-sm ${list.loading ? "opacity-60" : ""}`}>
          <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-12 px-4 py-3">
                <input
                  type="checkbox"
                  aria-label="Select all candidates on this page"
                  checked={pageAllSelected}
                  disabled={!selectable.length}
                  onChange={togglePage}
                  className="h-4 w-4 accent-primary-600"
                />
              </th>
              <th className="px-3 py-3">Candidate</th>
              <th className="px-3 py-3">Position</th>
              <th className="px-3 py-3">Exam result</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Interview</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.items.map((c) => {
              const canSelect = !c.upcomingInterview;
              const isSelected = selectedIds.has(c.id);
              const order = isSelected ? selected.findIndex((s) => s.id === c.id) + 1 : null;
              const tone = statusTone(c.status);
              return (
                <tr
                  key={c.id}
                  onClick={() => canSelect && toggle(c)}
                  className={`${canSelect ? "cursor-pointer hover:bg-slate-50" : "bg-slate-50/50 text-slate-400"} ${isSelected ? "bg-primary-50/60" : ""}`}
                >
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${c.user.name}`}
                      checked={isSelected}
                      disabled={!canSelect}
                      title={canSelect ? undefined : "Already has an upcoming interview"}
                      onChange={() => toggle(c)}
                      className="h-4 w-4 accent-primary-600"
                    />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      {c.user.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mediaUrl(c.user.imageUrl)} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-sm font-bold text-primary-700">
                          {c.user.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">
                          {order && <span className="mr-1.5 rounded bg-primary-600 px-1.5 py-0.5 text-[10px] font-bold text-white">#{order}</span>}
                          {c.user.name}
                        </p>
                        <p className="truncate text-xs text-slate-500">{c.user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <p className="text-slate-700">{c.job.title}</p>
                    <p className="text-xs text-slate-400">{c.department?.name || "Unassigned"}</p>
                  </td>
                  <td className="px-3 py-3">
                    {c.exam ? (
                      <div>
                        <p className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-emerald-700">
                          <Trophy size={13} /> Passed · {c.exam.score}/{c.exam.totalMarks}
                        </p>
                        <p className="max-w-[200px] truncate text-xs text-slate-500" title={c.exam.title}>
                          {c.exam.title} (pass {c.exam.passMark})
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">No passed exam</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-inset ${tone.badge}`}>
                      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                      {STATUS_LABELS[c.status] || c.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs">
                    {c.upcomingInterview ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 font-semibold text-amber-700">
                        <CalendarCheck2 size={13} /> {when(c.upcomingInterview.scheduledAt)}
                      </span>
                    ) : (
                      <span className="text-slate-400">Not scheduled</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!list.loading && !list.items.length && (
          <p className="px-6 py-12 text-center text-sm text-slate-500">
            {filters.show === "PASSED"
              ? "No candidates have passed an exam with these filters. Switch to “All applications” to see everyone."
              : "No candidates match these filters."}
          </p>
        )}
      </div>

      <Pagination
        page={list.page}
        pageSize={list.pageSize}
        total={list.total}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        loading={list.loading}
        label="candidates"
      />
    </Modal>
  );
}
