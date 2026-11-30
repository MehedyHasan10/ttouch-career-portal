"use client";

import { useState } from "react";
import { AlertTriangle, MonitorSmartphone } from "lucide-react";
import Modal from "./Modal";
import Pagination from "./Pagination";
import { usePagedList } from "./usePagedList";

type Violation = {
  id: string;
  type: string;
  counted: boolean;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
};

type Report = {
  attempt: {
    status: string;
    startedAt: string | null;
    submittedAt: string | null;
    submitReason: string | null;
    autoSubmitted: boolean;
    violationCount: number;
    startDevice: { browser?: string; os?: string; deviceType?: string; ipAddress?: string } | null;
    user: { name: string; email: string };
    exam: { title: string; durationMinutes: number };
  };
  policy: { maxViolations: number; autoSubmit: boolean };
  byType: Record<string, number>;
};

export const EVENT_LABELS: Record<string, string> = {
  TAB_HIDDEN: "Left the exam (tab/app switch or minimised)",
  WINDOW_BLUR: "Switched to another window",
  FULLSCREEN_EXIT: "Exited full screen",
  SCREENSHOT_KEY: "Screenshot key pressed",
  CONCURRENT_SESSION: "Opened in a second window/device",
  COPY_BLOCKED: "Copy blocked",
  PASTE_BLOCKED: "Paste blocked",
  CUT_BLOCKED: "Cut blocked",
  CONTEXT_MENU_BLOCKED: "Right-click / long-press blocked",
  DRAG_BLOCKED: "Drag and drop blocked",
  PRINT_BLOCKED: "Print blocked",
  SHORTCUT_BLOCKED: "Keyboard shortcut blocked",
  PAGE_RELOAD: "Page reloaded",
  OFFLINE: "Connection lost",
};

const REASONS: Record<string, string> = {
  MANUAL: "Submitted by the candidate",
  TIME_EXPIRED: "Submitted automatically — time ran out",
  VIOLATIONS: "Submitted automatically — too many violations",
};

const when = (value: string | null) => (value ? new Date(value).toLocaleString() : "—");

const describe = (details: Record<string, unknown> | null) =>
  details ? Object.entries(details).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`).join(" · ") : "";

/** Activity and violation report of one exam attempt. */
export default function ViolationReportModal({ attemptId, onClose }: { attemptId: string; onClose: () => void }) {
  const [counted, setCounted] = useState("");
  const list = usePagedList<Violation, Report>(`/admin/attempts/${attemptId}/violations`, { counted }, { pageSize: 50 });
  const report = list.response;
  const a = report?.attempt;

  return (
    <Modal
      size="xl"
      title={a ? `Activity report — ${a.user.name}` : "Activity report"}
      subtitle={a ? `${a.exam.title} · ${a.user.email}` : undefined}
      onClose={onClose}
    >
      {list.error && <p className="m-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}
      {a && report && (
        <div className="grid gap-3 border-b border-slate-100 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-500">Violations</p>
            <p className={`text-2xl font-bold ${a.violationCount ? "text-rose-600" : "text-slate-900"}`}>
              {a.violationCount}
              {report.policy.autoSubmit && <span className="text-sm font-semibold text-slate-400"> / {report.policy.maxViolations} allowed</span>}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-500">Outcome</p>
            <p className={`text-sm font-semibold ${a.autoSubmitted ? "text-amber-700" : "text-slate-800"}`}>
              {a.submitReason ? REASONS[a.submitReason] ?? a.submitReason : a.status === "STARTED" ? "In progress" : "Not started"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <p><span className="font-semibold text-slate-500">Started:</span> {when(a.startedAt)}</p>
            <p><span className="font-semibold text-slate-500">Submitted:</span> {when(a.submittedAt)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <p className="flex items-center gap-1 font-semibold text-slate-500"><MonitorSmartphone size={13} /> Started on</p>
            <p>{a.startDevice ? `${a.startDevice.browser ?? "?"} · ${a.startDevice.os ?? "?"} · ${a.startDevice.deviceType ?? "?"}` : "—"}</p>
            <p>IP {a.startDevice?.ipAddress ?? "—"}</p>
          </div>
          {Object.keys(report.byType).length > 0 && (
            <div className="flex flex-wrap gap-1.5 sm:col-span-2 lg:col-span-4">
              {Object.entries(report.byType).map(([type, count]) => (
                <span key={type} className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                  {EVENT_LABELS[type] ?? type}: {count}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 px-5 py-3">
        <p className="text-sm font-semibold text-slate-800">Timeline</p>
        <select
          aria-label="Filter events"
          value={counted}
          onChange={(e) => setCounted(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm"
        >
          <option value="">All events</option>
          <option value="YES">Counted violations</option>
          <option value="NO">Recorded only</option>
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className={`w-full min-w-[760px] text-left text-sm ${list.loading ? "opacity-60" : ""}`}>
          <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-3">Time</th>
              <th className="px-3 py-3">Event</th>
              <th className="px-3 py-3">Details</th>
              <th className="px-5 py-3">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.items.map((v) => (
              <tr key={v.id}>
                <td className="whitespace-nowrap px-5 py-2.5 text-xs text-slate-600">{new Date(v.createdAt).toLocaleTimeString()}</td>
                <td className="px-3 py-2.5">
                  <span className={`inline-flex items-center gap-1.5 text-sm ${v.counted ? "font-semibold text-rose-700" : "text-slate-700"}`}>
                    {v.counted && <AlertTriangle size={14} />}
                    {EVENT_LABELS[v.type] ?? v.type}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-xs text-slate-500">{describe(v.details)}</td>
                <td className="whitespace-nowrap px-5 py-2.5 text-xs text-slate-500">{v.ipAddress ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.loading && !list.items.length && <p className="px-6 py-10 text-center text-sm text-slate-500">No events recorded.</p>}
      </div>
      <Pagination
        page={list.page}
        pageSize={list.pageSize}
        total={list.total}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        loading={list.loading}
        label="events"
      />
    </Modal>
  );
}
