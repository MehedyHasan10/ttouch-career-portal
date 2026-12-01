"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { post } from "@/lib/api";
import Modal from "./Modal";
import Pagination from "./Pagination";
import { useDebouncedValue, usePagedList } from "./usePagedList";

type Invitation = {
  id: string;
  status: "PENDING" | "SENT" | "FAILED";
  sendCount: number;
  sentAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  user: { id: string; name: string; email: string };
  // Invited from a job application or from the talent pool.
  application: { id: string; status: string; job: { title: string } } | null;
  talentPoolMember?: { id: string; status: string; department: { name: string } | null } | null;
  attempt: { status: string; score: number | null; expiresAt: string } | null;
};

type Counts = { PENDING: number; SENT: number; FAILED: number };

const STATUS_STYLES = {
  SENT: "bg-emerald-50 text-emerald-700",
  PENDING: "bg-amber-50 text-amber-700",
  FAILED: "bg-rose-50 text-rose-700",
};
const STATUS_LABELS = { SENT: "Sent", PENDING: "Sending", FAILED: "Failed" };
const ATTEMPT_LABELS: Record<string, string> = {
  INVITED: "Not started",
  STARTED: "In progress",
  SUBMITTED: "Submitted",
  REVIEWED: "Reviewed",
};

const field =
  "h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100";

const when = (value: string | null) =>
  value ? new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

/** Invitation history and delivery status of one exam, with resend. */
export default function InvitationHistoryModal({
  exam,
  onClose,
  onChanged,
}: {
  exam: { id: string; title: string };
  onClose: () => void;
  onChanged: () => void;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const debounced = useDebouncedValue(search, 300);

  const list = usePagedList<Invitation, { counts: Counts }>(`/admin/exams/${exam.id}/invitations`, { search: debounced, status });
  const counts = list.response?.counts;

  async function resend(invitationIds?: string[]) {
    setBusy(invitationIds?.[0] ?? "all");
    try {
      const result = await post<{ queued: number; skipped: unknown[] }>(
        `/admin/exams/${exam.id}/invitations/resend`,
        invitationIds ? { invitationIds } : {},
      );
      toast.success(`${result.queued} invitation${result.queued === 1 ? "" : "s"} queued again`);
      await list.refresh();
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to resend");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      size="xl"
      title={`Invitation history — ${exam.title}`}
      subtitle={
        counts
          ? `${counts.SENT} sent · ${counts.FAILED} failed · ${counts.PENDING} sending`
          : "Loading…"
      }
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => void list.refresh()} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-primary-700">
            <RefreshCw size={15} className={list.loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button
            type="button"
            disabled={!counts?.FAILED || busy !== null}
            onClick={() => void resend()}
            className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
          >
            {busy === "all" ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            Resend all failed ({counts?.FAILED ?? 0})
          </button>
        </div>
      }
    >
      <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4 sm:px-6">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search invitations</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Candidate name or email" className={`${field} w-full pl-9`} />
        </label>
        <select aria-label="Filter by delivery status" value={status} onChange={(e) => setStatus(e.target.value)} className={field}>
          <option value="">All statuses</option>
          <option value="SENT">Sent</option>
          <option value="PENDING">Sending</option>
          <option value="FAILED">Failed</option>
        </select>
      </div>

      {list.error && <p className="mx-6 mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}

      <div className="overflow-x-auto">
        <table className={`w-full min-w-[900px] text-left text-sm ${list.loading ? "opacity-60" : ""}`}>
          <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3">Candidate</th>
              <th className="px-3 py-3">Position</th>
              <th className="px-3 py-3">Delivery</th>
              <th className="px-3 py-3">Sent</th>
              <th className="px-3 py-3">Exam</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.items.map((inv) => (
              <tr key={inv.id} className="align-top">
                <td className="px-5 py-3">
                  <p className="font-semibold text-slate-900">{inv.user.name}</p>
                  <p className="text-xs text-slate-500">{inv.user.email}</p>
                </td>
                <td className="px-3 py-3 text-slate-700">
                  {inv.application ? (
                    inv.application.job.title
                  ) : (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Talent pool</span>
                      {inv.talentPoolMember?.department?.name ?? ""}
                    </span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <span className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold ${STATUS_STYLES[inv.status]}`}>
                    {STATUS_LABELS[inv.status]}
                  </span>
                  {inv.sendCount > 1 && <span className="ml-2 text-xs text-slate-400">sent {inv.sendCount}×</span>}
                  {inv.lastError && <p className="mt-1 max-w-[260px] break-words text-xs text-rose-600">{inv.lastError}</p>}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">{when(inv.sentAt)}</td>
                <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">
                  {inv.attempt ? ATTEMPT_LABELS[inv.attempt.status] || inv.attempt.status : "—"}
                  {inv.attempt?.score != null && <span className="ml-1 font-semibold text-slate-800">({inv.attempt.score})</span>}
                </td>
                <td className="px-5 py-3 text-right">
                  {inv.status === "FAILED" && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void resend([inv.id])}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-primary-200 hover:text-primary-700 disabled:opacity-50"
                    >
                      {busy === inv.id ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Resend
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.loading && !list.items.length && (
          <p className="px-6 py-12 text-center text-sm text-slate-500">No invitations yet.</p>
        )}
      </div>

      <Pagination
        page={list.page}
        pageSize={list.pageSize}
        total={list.total}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        loading={list.loading}
        label="invitations"
      />
    </Modal>
  );
}
