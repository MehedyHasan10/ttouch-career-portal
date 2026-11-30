"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { Eye, Loader2, RefreshCw, Search } from "lucide-react";
import { post, request } from "@/lib/api";
import Modal from "@/components/admin/Modal";
import Pagination from "@/components/admin/Pagination";
import { dayEndIso, dayStartIso, useDebouncedValue, usePagedList } from "@/components/admin/usePagedList";

type Status = "QUEUED" | "SENDING" | "SENT" | "FAILED" | "SKIPPED";

type EmailJob = {
  id: string;
  to: string;
  subject: string;
  templateKey: string | null;
  category: string;
  status: Status;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  transport: string | null;
  sentAt: string | null;
  createdAt: string;
  examInvitationId: string | null;
};

type EmailDetail = EmailJob & { text: string; html: string | null };

const STATUS_STYLES: Record<Status, string> = {
  QUEUED: "bg-sky-50 text-sky-700",
  SENDING: "bg-amber-50 text-amber-700",
  SENT: "bg-emerald-50 text-emerald-700",
  FAILED: "bg-rose-50 text-rose-700",
  SKIPPED: "bg-slate-100 text-slate-600",
};
const STATUS_LABELS: Record<Status, string> = {
  QUEUED: "Queued",
  SENDING: "Sending",
  SENT: "Sent",
  FAILED: "Failed",
  SKIPPED: "Skipped",
};
const CATEGORY_LABELS: Record<string, string> = {
  notification: "Notification",
  invitation: "Exam invitation",
  account: "Account",
  test: "Test",
};
const TEMPLATE_LABELS: Record<string, string> = {
  APPLICATION_CONFIRMATION: "Application confirmation",
  CANDIDATE_SHORTLISTED: "Shortlisting",
  EXAM_INVITATION: "Exam invitation",
  INTERVIEW_INVITATION: "Interview invitation",
  APPLICATION_REJECTED: "Rejection",
  EXAM_RESULT: "Exam result",
  JOB_OFFER: "Job offer",
  PASSWORD_RESET: "Password reset",
};

const field =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100";
const when = (value: string | null) =>
  value ? new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

export default function EmailActivityPanel() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [templateKey, setTemplateKey] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [detail, setDetail] = useState<EmailDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const debounced = useDebouncedValue(search, 300);

  const list = usePagedList<EmailJob, { counts: Record<Status, number> }>("/admin/email/jobs", {
    search: debounced,
    status,
    category,
    templateKey,
    from: dayStartIso(from),
    to: dayEndIso(to),
  });
  const counts = list.response?.counts;

  async function open(id: string) {
    setBusy(id);
    try {
      setDetail(await request<EmailDetail>(`/admin/email/jobs/${id}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to open email");
    } finally {
      setBusy(null);
    }
  }

  async function retry(id: string) {
    setBusy(id);
    try {
      await post(`/admin/email/jobs/${id}/retry`, {});
      toast.success("Email queued again");
      await list.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to retry");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(STATUS_LABELS) as Status[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(status === s ? "" : s)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition ${STATUS_STYLES[s]} ${status === s ? "ring-current" : "ring-transparent"}`}
          >
            {STATUS_LABELS[s]} · {counts?.[s] ?? "–"}
          </button>
        ))}
        <button type="button" onClick={() => void list.refresh()} className="ml-auto inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-primary-700">
          <RefreshCw size={15} className={list.loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="relative sm:col-span-2">
          <span className="sr-only">Search emails</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Recipient or subject" className={`${field} pl-9`} />
        </label>
        <select aria-label="Filter by type" className={field} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All types</option>
          {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select aria-label="Filter by template" className={field} value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
          <option value="">All templates</option>
          {Object.entries(TEMPLATE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <input type="date" aria-label="From date" className={field} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" aria-label="To date" className={field} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
      </div>

      {list.error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}

      <div className="overflow-hidden rounded-2xl border border-slate-200">
        <div className="overflow-x-auto">
          <table className={`w-full min-w-[900px] text-left text-sm ${list.loading ? "opacity-60" : ""}`}>
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Created</th>
                <th className="px-3 py-3">Recipient</th>
                <th className="px-3 py-3">Subject</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.items.map((job) => (
                <tr key={job.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{when(job.createdAt)}</td>
                  <td className="px-3 py-3 text-slate-800">{job.to}</td>
                  <td className="max-w-[280px] px-3 py-3 text-slate-700">{job.subject}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">
                    {CATEGORY_LABELS[job.category] || job.category}
                    {job.templateKey && <span className="block text-slate-400">{TEMPLATE_LABELS[job.templateKey] || job.templateKey}</span>}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold ${STATUS_STYLES[job.status]}`}>
                      {STATUS_LABELS[job.status]}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      {job.status === "SENT"
                        ? `${when(job.sentAt)}${job.transport === "console" ? " · console only" : ""}`
                        : job.status === "QUEUED" && job.attempts > 0
                          ? `Retry ${job.attempts + 1}/${job.maxAttempts} at ${when(job.nextAttemptAt)}`
                          : `Attempts ${job.attempts}/${job.maxAttempts}`}
                    </span>
                    {job.lastError && <span className="mt-1 block max-w-[260px] break-words text-xs text-rose-600">{job.lastError}</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        title="View email"
                        aria-label={`View email to ${job.to}`}
                        disabled={busy === job.id}
                        onClick={() => void open(job.id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-primary-200 hover:text-primary-700"
                      >
                        {busy === job.id ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />}
                      </button>
                      {job.status === "FAILED" && job.category !== "invitation" && job.category !== "test" && (
                        <button
                          type="button"
                          title="Retry sending"
                          aria-label={`Retry email to ${job.to}`}
                          disabled={busy === job.id}
                          onClick={() => void retry(job.id)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:border-primary-200 hover:text-primary-700"
                        >
                          <RefreshCw size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.loading && !list.items.length && <p className="px-6 py-12 text-center text-sm text-slate-500">No emails match these filters.</p>}
        </div>
        <Pagination
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          onPageChange={list.setPage}
          onPageSizeChange={list.setPageSize}
          loading={list.loading}
          label="emails"
        />
      </div>

      {detail && (
        <Modal size="lg" title={detail.subject} subtitle={`To ${detail.to} · ${STATUS_LABELS[detail.status]}`} onClose={() => setDetail(null)}>
          <div className="space-y-3 p-5">
            {detail.lastError && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{detail.lastError}</p>}
            {detail.category === "invitation" && (
              <p className="text-xs text-slate-500">Personal exam links are hidden here for security.</p>
            )}
            {detail.html ? (
              <iframe title="Email content" sandbox="" srcDoc={detail.html} className="h-[60vh] w-full rounded-xl border border-slate-200" />
            ) : (
              <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm text-slate-800">{detail.text}</pre>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
