"use client";

import { useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { useSession } from "@/lib/session";
import Pagination from "@/components/admin/Pagination";
import { dayEndIso, dayStartIso, useDebouncedValue, usePagedList } from "@/components/admin/usePagedList";

type AuditEntry = {
  id: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { id: string; name: string; email: string } | null;
};

// Readable names for recorded actions; unknown ones are shown as stored.
const ACTION_LABELS: Record<string, string> = {
  "exam.created": "Exam created",
  "exam.invitations_sent": "Exam invitations sent",
  "exam.invitations_resent": "Exam invitations resent",
  "email_settings.updated": "Email settings updated",
  "email_settings.test_sent": "Test email sent",
  "email_settings.test_failed": "Test email failed",
  "email_template.updated": "Email template updated",
  "email_template.reset": "Email template reset",
  "email.retried": "Email retried",
};

const field =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100";

function describe(details: AuditEntry["details"]) {
  if (!details) return "—";
  return Object.entries(details)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") || "none" : String(value)}`)
    .join(" · ");
}

export default function AuditLogPage() {
  const { user, loading } = useSession();
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const debounced = useDebouncedValue(search, 300);
  const isAdmin = user?.role === "ADMIN";

  const list = usePagedList<AuditEntry, { actions: string[] }>(
    "/admin/audit-logs",
    { search: debounced, action, from: dayStartIso(from), to: dayEndIso(to) },
    { pageSize: 50, enabled: isAdmin },
  );

  if (loading) return <div className="rounded-xl bg-white p-8 text-slate-600">Loading…</div>;
  if (!isAdmin) return <div className="rounded-xl bg-white p-8 text-slate-600">Administrator access is required to view the audit log.</div>;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary-700">Settings</p>
          <h1 className="text-2xl font-bold text-slate-900">Audit Log</h1>
          <p className="mt-1 text-sm text-slate-500">Who changed email settings and templates, created exams and sent invitations.</p>
        </div>
        <button
          type="button"
          onClick={() => void list.refresh()}
          aria-label="Refresh"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw size={16} className={list.loading ? "animate-spin" : ""} /> Refresh
        </button>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-[minmax(0,1fr)_220px_160px_160px]">
          <label className="relative">
            <span className="sr-only">Search audit log</span>
            <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Action, record type, or person" className={`${field} pl-9`} />
          </label>
          <select aria-label="Filter by action" className={field} value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">All actions</option>
            {(list.response?.actions ?? []).map((a) => (
              <option key={a} value={a}>{ACTION_LABELS[a] || a}</option>
            ))}
          </select>
          <input type="date" aria-label="From date" className={field} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" aria-label="To date" className={field} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </div>

        {list.error && <p className="m-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}

        <div className="overflow-x-auto">
          <table className={`w-full min-w-[860px] text-left text-sm ${list.loading ? "opacity-60" : ""}`}>
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-3 py-3">Who</th>
                <th className="px-3 py-3">Action</th>
                <th className="px-3 py-3">Details</th>
                <th className="px-4 py-3">IP address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.items.map((entry) => (
                <tr key={entry.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{new Date(entry.createdAt).toLocaleString()}</td>
                  <td className="px-3 py-3">
                    {entry.actor ? (
                      <>
                        <p className="font-semibold text-slate-900">{entry.actor.name}</p>
                        <p className="text-xs text-slate-500">{entry.actor.email}</p>
                      </>
                    ) : (
                      <span className="text-xs text-slate-400">Deleted user</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-slate-800">{ACTION_LABELS[entry.action] || entry.action}</p>
                    {entry.entity && <p className="text-xs text-slate-400">{entry.entity}{entry.entityId ? ` · ${entry.entityId}` : ""}</p>}
                  </td>
                  <td className="max-w-[360px] break-words px-3 py-3 text-xs text-slate-600">{describe(entry.details)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{entry.ipAddress || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.loading && !list.items.length && <p className="px-6 py-12 text-center text-sm text-slate-500">No audit entries match these filters.</p>}
        </div>
        <Pagination
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          onPageChange={list.setPage}
          onPageSizeChange={list.setPageSize}
          loading={list.loading}
          label="entries"
        />
      </section>
    </div>
  );
}
