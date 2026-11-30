"use client";
import { useState } from "react";
import { request, patch } from "@/lib/api";
import toast from "react-hot-toast";
import Pagination from "@/components/admin/Pagination";
import ViolationReportModal from "@/components/admin/ViolationReportModal";
import ViolationBadge from "@/components/admin/ViolationBadge";
import { useDebouncedValue, usePagedList } from "@/components/admin/usePagedList";
export default function Reviews() {
  const [busy, setBusy] = useState("");
  const [reportId, setReportId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const debouncedSearch = useDebouncedValue(search, 300);
  const list = usePagedList<any>("/admin/attempts", { search: debouncedSearch, status });
  const attempts = list.items;
  const load = list.refresh;
  async function evaluate(id: string) {
    setBusy(id);
    try {
      const r: any = await request(`/admin/attempts/${id}/ai-evaluate`, {
        method: "POST",
      });
      toast.success(
        `AI evaluated ${r.results.filter((x: any) => !x.error).length} answers; review required`,
      );
      await load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy("");
    }
  }
  async function mark(id: string, marks: number, max: number) {
    const value = window.prompt(`Award marks (0-${max})`, String(marks));
    if (value === null) return;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > max)
      return toast.error("Invalid mark");
    try {
      await patch(`/admin/answers/${id}`, { awardedMarks: n });
      toast.success("Marks saved");
      await load();
    } catch (e: any) {
      toast.error(e.message);
    }
  }
  async function finalize(id: string) {
    if (!confirm("Finalize human-reviewed marks?")) return;
    try {
      await request(`/admin/attempts/${id}/finalize`, {
        method: "POST",
        body: JSON.stringify({ notes: "Reviewed by HR" }),
      });
      toast.success("Review finalized");
      await load();
    } catch (e: any) {
      toast.error(e.message);
    }
  }
  return (
    <main className="space-y-5">
      <h1>Exam Evaluation & Human Review</h1>
      <p className="text-slate-600">
        AI grades are advisory. Review every answer before finalizing.
      </p>
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[1fr_220px]">
        <input
          aria-label="Search attempts"
          className="h-11 rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search candidate name, email or exam title..."
        />
        <select
          aria-label="Filter by review status"
          className="h-11 rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-primary-400 focus:ring-4 focus:ring-primary-50"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="ALL">All submitted exams</option>
          <option value="SUBMITTED">Awaiting review</option>
          <option value="REVIEWED">Reviewed</option>
        </select>
      </div>
      {list.error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>}
      {!list.loading && !attempts.length && (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          No exam attempts match these filters.
        </p>
      )}
      {attempts.map((a) => (
        <section className="card space-y-4" key={a.id}>
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <h2>
                {a.user.name} — {a.exam.title}
              </h2>
              <p className="text-sm">
                {a.user.email} · {a.status} · Score: {a.score ?? "Pending"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ViolationBadge attempt={a} onOpen={() => setReportId(a.id)} />
              <button
                className="btn"
                disabled={busy === a.id}
                onClick={() => evaluate(a.id)}
              >
                AI suggestions
              </button>
              <button className="btn" onClick={() => finalize(a.id)}>
                Finalize review
              </button>
            </div>
          </div>
          {a.answers.map((ans: any) => (
            <div key={ans.id} className="rounded-xl border p-4 space-y-2">
              <strong>{ans.question.prompt}</strong>
              <p className="whitespace-pre-wrap text-sm">
                {ans.question.type === "MCQ"
                  ? `Selected option: ${ans.selectedOption}`
                  : ans.textAnswer || "(No answer)"}
              </p>
              <p className="text-sm">
                AI suggested: {ans.aiSuggestedMarks ?? "—"} /{" "}
                {ans.question.marks} · Reviewer awarded:{" "}
                {ans.awardedMarks ?? "Pending"}
              </p>
              <p className="text-sm text-slate-500">{ans.feedback}</p>
              <button
                className="btn"
                onClick={() =>
                  mark(
                    ans.id,
                    ans.awardedMarks ?? ans.aiSuggestedMarks ?? 0,
                    ans.question.marks,
                  )
                }
              >
                Set reviewer marks
              </button>
            </div>
          ))}
        </section>
      ))}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <Pagination
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          onPageChange={list.setPage}
          onPageSizeChange={list.setPageSize}
          loading={list.loading}
          label="exam attempts"
        />
      </div>
      {reportId && <ViolationReportModal attemptId={reportId} onClose={() => setReportId(null)} />}
    </main>
  );
}
