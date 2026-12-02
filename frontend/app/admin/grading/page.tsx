"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Eye, Loader2, PencilLine, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { request } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import AdminGate from "@/components/admin/AdminGate";
import Pagination from "@/components/admin/Pagination";
import ViolationReportModal from "@/components/admin/ViolationReportModal";
import ViolationBadge from "@/components/admin/ViolationBadge";
import AnswerSheetModal from "@/components/admin/AnswerSheetModal";
import { useDebouncedValue, usePagedList } from "@/components/admin/usePagedList";
import { input, secondary } from "@/components/admin/ui";

type Row = {
  id: string;
  status: "SUBMITTED" | "REVIEWED";
  score: number | null;
  submittedAt: string | null;
  violationCount: number;
  autoSubmitted: boolean;
  submitReason: string | null;
  user: { name: string; email: string };
  exam: { id: string; title: string; passMark: number; questions: { type: string; marks: number }[] };
  // Written answers still waiting for final marks.
  _count: { answers: number };
};

type Counts = { counts: { SUBMITTED: number; REVIEWED: number } };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function Page() {
  const { user, loading } = useAdminData([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [examId, setExamId] = useState("");
  const [exams, setExams] = useState<{ id: string; title: string }[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(search, 300);
  const list = usePagedList<Row, Counts>("/admin/attempts", { view: "summary", search: debouncedSearch, status, examId });

  useEffect(() => {
    if (!user) return;
    request<{ id: string; title: string }[]>("/admin/exams")
      .then((all) => setExams(all.map(({ id, title }) => ({ id, title }))))
      .catch(() => setExams([]));
  }, [user]);

  const counts = list.response?.counts;

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-primary-700">Recruitment Management</p>
            <h1 className="text-3xl font-bold text-slate-900">Grading</h1>
            <p className="mt-1 text-sm text-slate-500">Open a candidate&apos;s answer sheet to check their answers and mark written questions.</p>
          </div>
          <button type="button" className={`${secondary} gap-2`} onClick={() => void list.refresh()}>
            <RefreshCw size={16} className={list.loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setStatus(status === "SUBMITTED" ? "ALL" : "SUBMITTED")}
            className={`flex items-center justify-between rounded-2xl border bg-white p-4 text-left shadow-sm transition ${status === "SUBMITTED" ? "border-amber-300 ring-2 ring-amber-100" : "border-slate-200 hover:border-amber-200"}`}
          >
            <span>
              <span className="block text-sm text-slate-500">Awaiting review</span>
              <span className="mt-1 block text-2xl font-bold text-slate-900">{counts?.SUBMITTED ?? "–"}</span>
            </span>
            <span className="rounded-xl bg-amber-50 p-3 text-amber-700"><PencilLine size={22} /></span>
          </button>
          <button
            type="button"
            onClick={() => setStatus(status === "REVIEWED" ? "ALL" : "REVIEWED")}
            className={`flex items-center justify-between rounded-2xl border bg-white p-4 text-left shadow-sm transition ${status === "REVIEWED" ? "border-emerald-300 ring-2 ring-emerald-100" : "border-slate-200 hover:border-emerald-200"}`}
          >
            <span>
              <span className="block text-sm text-slate-500">Result published</span>
              <span className="mt-1 block text-2xl font-bold text-slate-900">{counts?.REVIEWED ?? "–"}</span>
            </span>
            <span className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><CheckCircle2 size={22} /></span>
          </button>
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-[1fr_240px_200px]">
            <span className="relative block">
              <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-slate-400" />
              <input
                aria-label="Search attempts"
                className={`${input} pl-9`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search candidate name, email or exam title..."
              />
            </span>
            <select aria-label="Filter by exam" className={input} value={examId} onChange={(e) => setExamId(e.target.value)}>
              <option value="">All exams</option>
              {exams.map((e) => (
                <option key={e.id} value={e.id}>{e.title}</option>
              ))}
            </select>
            <select aria-label="Filter by review status" className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ALL">All submitted exams</option>
              <option value="SUBMITTED">Awaiting review</option>
              <option value="REVIEWED">Result published</option>
            </select>
          </div>

          {list.error && <p className="m-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}

          <div className="overflow-x-auto">
            <table className={`w-full min-w-[900px] text-left text-sm ${list.loading && list.items.length ? "opacity-60" : ""}`}>
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Candidate</th>
                  <th className="px-4 py-3.5">Exam</th>
                  <th className="px-4 py-3.5">Submitted</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Violations</th>
                  <th className="px-4 py-3.5">Score</th>
                  <th className="px-5 py-3.5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.items.map((row) => {
                  const total = row.exam.questions.reduce((n, q) => n + q.marks, 0);
                  const score = row.score ?? 0;
                  const pending = row._count.answers;
                  const published = row.status === "REVIEWED";
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{row.user.name}</p>
                        <p className="text-xs text-slate-500">{row.user.email}</p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">{row.exam.title}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-600">{row.submittedAt ? when(row.submittedAt) : "—"}</td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                            published ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200"
                          }`}
                        >
                          {published ? <CheckCircle2 size={13} /> : <ShieldAlert size={13} />}
                          {published ? "Result published" : "Awaiting review"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <ViolationBadge attempt={row} onOpen={() => setReportId(row.id)} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span className="font-bold tabular-nums text-slate-900">
                          {fmt(score)} / {total}
                        </span>
                        <span
                          className={`block text-xs ${
                            !published && pending ? "font-semibold text-amber-700" : published ? (score >= row.exam.passMark ? "font-semibold text-emerald-700" : "font-semibold text-rose-700") : "text-slate-500"
                          }`}
                        >
                          {!published && pending
                            ? `${pending} written to mark`
                            : published
                              ? score >= row.exam.passMark
                                ? "Passed"
                                : "Not passed"
                              : "Ready to publish"}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => setOpen(row.id)}
                            title="View answer sheet"
                            aria-label={`View answer sheet of ${row.user.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-700 hover:bg-primary-100"
                          >
                            <Eye size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!list.items.length && (
              <p className="flex items-center justify-center gap-2 px-6 py-14 text-sm text-slate-500">
                {list.loading ? <><Loader2 size={16} className="animate-spin" /> Loading exam attempts…</> : "No exam attempts match these filters."}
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
            label="exam attempts"
          />
        </section>
      </div>
      {open && <AnswerSheetModal attemptId={open} onClose={() => setOpen(null)} onChanged={() => void list.refresh()} />}
      {reportId && <ViolationReportModal attemptId={reportId} onClose={() => setReportId(null)} />}
    </AdminGate>
  );
}
