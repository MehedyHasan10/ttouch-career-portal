"use client";

import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FilterX,
  Loader2,
  ClipboardList,
  RefreshCw,
  Save,
  Search,
  Send,
  UserRoundSearch,
  XCircle,
} from "lucide-react";
import { mediaUrl, post, request } from "@/lib/api";
import { statusTone } from "@/lib/statusColors";
import Modal from "./Modal";
import Pagination from "./Pagination";
import { dayEndIso, dayStartIso, toQuery, useDebouncedValue, usePagedList } from "./usePagedList";
import TalentPoolInvitePicker from "./TalentPoolInvitePicker";
import { APPLICATION_STATUSES, InvitationBadge, type InvitationState, type InvitedElsewhere } from "./invitationShared";

export type InviteExam = {
  id?: string;
  title: string;
  durationMinutes: number;
  examDate?: string | null;
  published?: boolean;
};

type Candidate = {
  id: string;
  createdAt: string;
  status: string;
  shortlisted: boolean;
  user: { id: string; name: string; email: string; imageUrl: string | null };
  job: { id: string; title: string };
  department: { id: string; name: string } | null;
  invitation: InvitationState | null;
  invitedElsewhere: InvitedElsewhere | null;
};

type Job = { id: string; title: string; departmentId?: string };
type Department = { id: string; name: string };
type InviteResult = {
  batchId: string;
  queued: number;
  skipped: { applicationId?: string; talentPoolMemberId?: string; reason: string }[];
  published: boolean;
};
type Counts = { PENDING: number; SENT: number; FAILED: number };
type FailedInvitation = { id: string; lastError: string | null; user: { name: string; email: string } };

const SORTS = [
  { value: "createdAt:desc", label: "Newest applications" },
  { value: "createdAt:asc", label: "Oldest applications" },
  { value: "name:asc", label: "Name A–Z" },
  { value: "name:desc", label: "Name Z–A" },
  { value: "job:asc", label: "Position A–Z" },
  { value: "status:asc", label: "Status" },
];

const emptyFilters = {
  search: "",
  departmentId: "",
  jobId: "",
  from: "",
  to: "",
  status: "",
  shortlisted: "",
  invitation: "",
  sort: "createdAt:desc",
};

const field =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100";
const caption = "mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

const canInvite = (c: Candidate) => !c.invitedElsewhere && (!c.invitation || c.invitation.status === "FAILED");

const TABS = [
  { id: "applications", label: "Applications", icon: ClipboardList },
  { id: "talentPool", label: "Talent Pool", icon: UserRoundSearch },
] as const;

/**
 * Picks candidates for an exam and emails them invitations. For a new exam,
 * `saveExam` stores it first (sending, or "Save without sending").
 */
export default function InviteCandidatesModal({
  exam,
  saveExam,
  onClose,
  onDone,
}: {
  exam: InviteExam;
  saveExam?: () => Promise<string>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [examId, setExamId] = useState(exam.id);
  const [filters, setFilters] = useState(emptyFilters);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Talent pool candidates are chosen on their own tab and sent together.
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("applications");
  const [poolSelected, setPoolSelected] = useState<Set<string>>(new Set());
  const [poolRefresh, setPoolRefresh] = useState(0);
  const [phase, setPhase] = useState<"select" | "confirm" | "sending" | "result">("select");
  const [result, setResult] = useState<InviteResult | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [polling, setPolling] = useState(false);
  const [failedList, setFailedList] = useState<FailedInvitation[]>([]);
  const [selectingAll, setSelectingAll] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);

  const search = useDebouncedValue(filters.search, 300);
  const [sort, order] = filters.sort.split(":");

  useEffect(() => {
    void request<Job[]>("/jobs?all=true").then(setJobs).catch(() => setJobs([]));
    void request<Department[]>("/departments").then(setDepartments).catch(() => setDepartments([]));
  }, []);

  const query = {
    examId,
    search,
    departmentId: filters.departmentId,
    jobId: filters.jobId,
    from: dayStartIso(filters.from),
    to: dayEndIso(filters.to),
    status: filters.status,
    shortlisted: filters.shortlisted,
    invitation: examId ? filters.invitation : "",
  };

  const list = usePagedList<Candidate>("/admin/exams/candidates", { ...query, sort, order }, { pageSize: 10 });

  const visibleJobs = useMemo(
    () => jobs.filter((j) => !filters.departmentId || j.departmentId === filters.departmentId),
    [jobs, filters.departmentId],
  );

  const pageSelectable = list.items.filter(canInvite);
  const pageAllSelected = pageSelectable.length > 0 && pageSelectable.every((c) => selected.has(c.id));
  const hasFilters = JSON.stringify({ ...filters, sort: "" }) !== JSON.stringify({ ...emptyFilters, sort: "" });

  const setFilter = (key: keyof typeof emptyFilters, value: string) =>
    setFilters((prev) => ({ ...prev, [key]: value, ...(key === "departmentId" ? { jobId: "" } : {}) }));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePage() {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of pageSelectable) {
        if (pageAllSelected) next.delete(c.id);
        else next.add(c.id);
      }
      return next;
    });
  }

  async function selectAllMatching() {
    setSelectingAll(true);
    try {
      const { ids, truncated } = await request<{ ids: string[]; truncated: boolean }>(
        `/admin/exams/candidates/ids?${toQuery(query)}`,
      );
      setSelected((prev) => new Set([...prev, ...ids]));
      if (truncated) toast("Only the first 5,000 matching candidates were selected.", { icon: "⚠️" });
      else toast.success(`${ids.length} matching candidate${ids.length === 1 ? "" : "s"} selected`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to select candidates");
    } finally {
      setSelectingAll(false);
    }
  }

  async function ensureSaved() {
    if (examId) return examId;
    const id = await saveExam!();
    setExamId(id);
    return id;
  }

  async function saveOnly() {
    setPhase("sending");
    try {
      await ensureSaved();
      toast.success("Exam saved without sending invitations");
      onDone();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save the exam");
      setPhase("select");
    }
  }

  async function send(path: "invitations" | "invitations/resend", body: object) {
    setPhase("sending");
    try {
      const id = await ensureSaved();
      const response = await post<InviteResult>(`/admin/exams/${id}/${path}`, body);
      setResult(response);
      setCounts(null);
      setFailedList([]);
      setSelected(new Set());
      setPoolSelected(new Set());
      setPhase("result");
      if (response.published) toast.success("The exam was published so candidates can take it");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to send invitations");
      setPhase(result ? "result" : "select");
    }
  }

  // Follow the delivery of the last send until nothing is pending.
  useEffect(() => {
    if (phase !== "result" || !result || !examId || !result.queued) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    setPolling(true);

    async function poll() {
      try {
        const base = `/admin/exams/${examId}/invitations?batchId=${result!.batchId}`;
        const page = await request<{ counts: Counts }>(`${base}&page=1&pageSize=1`);
        if (stopped) return;
        setCounts(page.counts);
        if (page.counts.PENDING > 0 && Date.now() - started < 90_000) {
          timer = setTimeout(poll, 2000);
          return;
        }
        if (page.counts.FAILED) {
          const failed = await request<{ items: FailedInvitation[] }>(`${base}&status=FAILED&page=1&pageSize=50`);
          if (!stopped) setFailedList(failed.items);
        }
      } catch {
        // Keep the last counts; the history view has the details.
      }
      if (!stopped) setPolling(false);
    }

    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [phase, result, examId]);

  const skippedSummary = useMemo(() => {
    const byReason = new Map<string, number>();
    for (const s of result?.skipped ?? []) byReason.set(s.reason, (byReason.get(s.reason) ?? 0) + 1);
    return [...byReason.entries()];
  }, [result]);

  const examDate = exam.examDate ? new Date(exam.examDate).toLocaleString() : "Any time before the link expires";
  const totalSelected = selected.size + poolSelected.size;

  const footer =
    phase === "result" ? (
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!polling && (counts?.FAILED ?? 0) > 0 && (
          <button type="button" className={secondary} onClick={() => void send("invitations/resend", { batchId: result!.batchId })}>
            <RefreshCw size={16} /> Resend failed ({counts!.FAILED})
          </button>
        )}
        <button
          type="button"
          className={secondary}
          onClick={() => {
            setPhase("select");
            void list.refresh();
            setPoolRefresh((n) => n + 1);
          }}
        >
          Invite more candidates
        </button>
        <button
          type="button"
          className={primary}
          onClick={() => {
            onDone();
            onClose();
          }}
        >
          Done
        </button>
      </div>
    ) : phase === "confirm" ? (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" className={secondary} onClick={() => setPhase("select")}>
          Back
        </button>
        <button
          type="button"
          className={primary}
          onClick={() => void send("invitations", { applicationIds: [...selected], talentPoolMemberIds: [...poolSelected] })}
        >
          <Send size={16} /> Yes, send {totalSelected} invitation{totalSelected === 1 ? "" : "s"}
        </button>
      </div>
    ) : (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          <strong className="text-slate-900">{totalSelected.toLocaleString()}</strong> candidate{totalSelected === 1 ? "" : "s"} selected
          {totalSelected > 0 && (
            <span className="text-xs text-slate-500">
              {" "}
              ({selected.size.toLocaleString()} from applications · {poolSelected.size.toLocaleString()} from talent pool)
            </span>
          )}
          {totalSelected > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelected(new Set());
                setPoolSelected(new Set());
              }}
              className="ml-2 text-xs font-semibold text-primary-700 hover:underline"
            >
              Clear
            </button>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {!examId && saveExam && (
            <button type="button" className={secondary} disabled={phase === "sending"} onClick={() => void saveOnly()}>
              <Save size={16} /> Save without sending
            </button>
          )}
          <button
            type="button"
            className={primary}
            disabled={!totalSelected || phase === "sending"}
            onClick={() => setPhase("confirm")}
          >
            {phase === "sending" ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {phase === "sending" ? "Working..." : `Send invitation${totalSelected === 1 ? "" : "s"} (${totalSelected})`}
          </button>
        </div>
      </div>
    );

  return (
    <Modal
      size="xl"
      title={`Invite candidates — ${exam.title}`}
      subtitle={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1">
            <Clock3 size={14} /> {exam.durationMinutes} min
          </span>
          <span>Exam date: {examDate}</span>
          {!examId && <span className="font-semibold text-amber-700">Not saved yet</span>}
        </span>
      }
      onClose={onClose}
      locked={phase === "sending"}
      footer={footer}
    >
      {phase === "confirm" ? (
        <div className="mx-auto max-w-xl space-y-4 p-6 text-sm text-slate-700">
          <div className="flex items-start gap-3 rounded-2xl border border-primary-100 bg-primary-50/60 p-4">
            <Send size={20} className="mt-0.5 shrink-0 text-primary-600" />
            <div>
              <p className="text-base font-bold text-slate-900">
                Send the exam invitation to {totalSelected.toLocaleString()} candidate{totalSelected === 1 ? "" : "s"}?
              </p>
              <p className="mt-1">
                {selected.size.toLocaleString()} from applications · {poolSelected.size.toLocaleString()} from the talent pool. Each candidate
                gets an individual email with a personal, secure exam link.
              </p>
            </div>
          </div>
          <ul className="list-disc space-y-1.5 pl-5">
            {!examId && <li>The exam question set is saved first.</li>}
            {(!examId || exam.published === false) && <li>The exam is published so candidates can open it.</li>}
            <li>Candidates who were already invited are skipped; failed invitations are sent again with a new link.</li>
            <li>Someone who is both an applicant and in the talent pool is invited only once.</li>
            <li>Delivery happens in the background — you&apos;ll see how many were sent and how many failed.</li>
          </ul>
        </div>
      ) : phase === "result" && result ? (
        <div className="space-y-5 p-6">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              { label: "Sent", value: counts?.SENT ?? 0, icon: CheckCircle2, tone: "text-emerald-700 bg-emerald-50" },
              { label: "Failed", value: counts?.FAILED ?? 0, icon: XCircle, tone: "text-rose-700 bg-rose-50" },
              { label: "Sending", value: counts?.PENDING ?? result.queued, icon: Loader2, tone: "text-amber-700 bg-amber-50" },
              { label: "Skipped", value: result.skipped.length, icon: AlertTriangle, tone: "text-slate-700 bg-slate-100" },
            ].map(({ label, value, icon: Icon, tone }) => (
              <div key={label} className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4">
                <span className={`rounded-xl p-2.5 ${tone}`}>
                  <Icon size={18} className={label === "Sending" && polling ? "animate-spin" : undefined} />
                </span>
                <div>
                  <p className="text-xs font-semibold text-slate-500">{label}</p>
                  <p className="text-2xl font-bold text-slate-900">{value.toLocaleString()}</p>
                </div>
              </div>
            ))}
          </div>

          <p className="text-sm text-slate-600">
            {!result.queued
              ? "No new invitations were sent."
              : polling
                ? `Sending ${result.queued.toLocaleString()} invitation${result.queued === 1 ? "" : "s"}…`
                : (counts?.PENDING ?? 0) > 0
                  ? "Some emails are still being retried in the background. Check the exam's invitation history for updates."
                  : "Delivery finished."}
          </p>

          {skippedSummary.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <p className="font-semibold text-slate-800">Skipped</p>
              <ul className="mt-1 space-y-0.5 text-slate-600">
                {skippedSummary.map(([reason, count]) => (
                  <li key={reason}>
                    {reason}: {count}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {failedList.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 text-sm">
              <p className="font-semibold text-rose-800">Failed invitations</p>
              <ul className="mt-2 space-y-1.5">
                {failedList.map((f) => (
                  <li key={f.id} className="text-rose-800">
                    <span className="font-medium">{f.user.name}</span> ({f.user.email}){" "}
                    <span className="text-rose-600">— {f.lastError || "Unknown error"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div>
          <div role="tablist" aria-label="Candidate source" className="flex flex-wrap gap-1 border-b border-slate-200 px-4 sm:px-6">
            {TABS.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              const count = id === "applications" ? selected.size : poolSelected.size;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(id)}
                  className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
                    active ? "border-primary-600 text-primary-700" : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Icon size={17} />
                  {label}
                  {count > 0 && (
                    <span className={`rounded-full px-2 py-0.5 text-xs ${active ? "bg-primary-50 text-primary-700" : "bg-slate-100 text-slate-600"}`}>
                      {count.toLocaleString()} selected
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {tab === "talentPool" ? (
            <TalentPoolInvitePicker
              examId={examId}
              departments={departments}
              selected={poolSelected}
              onChange={setPoolSelected}
              refreshKey={poolRefresh}
            />
          ) : (
          <div>
          <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            <label className="sm:col-span-2">
              <span className={caption}>Search</span>
              <span className="relative block">
                <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
                <input
                  value={filters.search}
                  onChange={(e) => setFilter("search", e.target.value)}
                  placeholder="Candidate name or email"
                  className={`${field} pl-9`}
                />
              </span>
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
              <span className={caption}>Applied position</span>
              <select className={field} value={filters.jobId} onChange={(e) => setFilter("jobId", e.target.value)}>
                <option value="">All positions</option>
                {visibleJobs.map((j) => (
                  <option key={j.id} value={j.id}>{j.title}</option>
                ))}
              </select>
            </label>
            <label>
              <span className={caption}>Applied from</span>
              <input type="date" className={field} value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter("from", e.target.value)} />
            </label>
            <label>
              <span className={caption}>Applied to</span>
              <input type="date" className={field} value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter("to", e.target.value)} />
            </label>
            <label>
              <span className={caption}>Application status</span>
              <select className={field} value={filters.status} onChange={(e) => setFilter("status", e.target.value)}>
                <option value="">All statuses</option>
                {Object.entries(APPLICATION_STATUSES).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label>
              <span className={caption}>Shortlisted</span>
              <select className={field} value={filters.shortlisted} onChange={(e) => setFilter("shortlisted", e.target.value)}>
                <option value="">All candidates</option>
                <option value="YES">Shortlisted only</option>
                <option value="NO">Not shortlisted</option>
              </select>
            </label>
            <label>
              <span className={caption}>Invitation</span>
              <select
                className={field}
                value={filters.invitation}
                disabled={!examId}
                title={examId ? undefined : "Available once the exam is saved"}
                onChange={(e) => setFilter("invitation", e.target.value)}
              >
                <option value="">Any invitation status</option>
                <option value="NOT_INVITED">Not invited</option>
                <option value="SENT">Invited</option>
                <option value="PENDING">Sending</option>
                <option value="FAILED">Failed</option>
              </select>
            </label>
            <label>
              <span className={caption}>Sort by</span>
              <select className={field} value={filters.sort} onChange={(e) => setFilter("sort", e.target.value)}>
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </label>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-2">
              <button type="button" className={`${secondary} h-10 py-0`} disabled={!hasFilters} onClick={() => setFilters(emptyFilters)}>
                <FilterX size={16} /> Clear filters
              </button>
              <button
                type="button"
                className={`${secondary} h-10 py-0`}
                disabled={!list.total || selectingAll}
                onClick={() => void selectAllMatching()}
              >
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
                      disabled={!pageSelectable.length}
                      onChange={togglePage}
                      className="h-4 w-4 accent-primary-600"
                    />
                  </th>
                  <th className="px-3 py-3">Candidate</th>
                  <th className="px-3 py-3">Applied position</th>
                  <th className="px-3 py-3">Department</th>
                  <th className="px-3 py-3">Applied on</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Shortlisted</th>
                  <th className="px-3 py-3">Invitation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.items.map((c) => {
                  const selectable = canInvite(c);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => selectable && toggle(c.id)}
                      className={`${selectable ? "cursor-pointer hover:bg-slate-50" : "bg-slate-50/50 text-slate-400"} ${selected.has(c.id) ? "bg-primary-50/60" : ""}`}
                    >
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select ${c.user.name}`}
                          checked={selected.has(c.id)}
                          disabled={!selectable}
                          title={selectable ? undefined : "Already invited to this exam"}
                          onChange={() => toggle(c.id)}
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
                            <p className="truncate font-semibold text-slate-900">{c.user.name}</p>
                            <p className="truncate text-xs text-slate-500">{c.user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-700">{c.job.title}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                          {c.department?.name || "Unassigned"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formatDate(c.createdAt)}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold ring-1 ring-inset ${statusTone(c.status).badge}`}>
                          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${statusTone(c.status).dot}`} />
                          {APPLICATION_STATUSES[c.status] || c.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs font-semibold">
                        {c.shortlisted ? <span className="text-emerald-700">Shortlisted</span> : <span className="text-slate-400">Not shortlisted</span>}
                      </td>
                      <td className="px-3 py-3">
                        <InvitationBadge invitation={c.invitation} elsewhere={c.invitedElsewhere} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!list.loading && !list.items.length && (
              <p className="px-6 py-12 text-center text-sm text-slate-500">No candidates match these filters.</p>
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
          </div>
          )}
        </div>
      )}
    </Modal>
  );
}
