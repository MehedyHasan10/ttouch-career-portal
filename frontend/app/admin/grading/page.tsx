"use client";
import { useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { API, post, patch } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import { useAction } from "@/components/admin/useAction";
import AdminGate from "@/components/admin/AdminGate";
import Pagination from "@/components/admin/Pagination";
import ViolationReportModal from "@/components/admin/ViolationReportModal";
import ViolationBadge from "@/components/admin/ViolationBadge";
import { useDebouncedValue, usePagedList } from "@/components/admin/usePagedList";
import {
  Panel,
  Empty,
  Status,
  input,
  button,
  secondary,
  label,
  applicationStatuses,
  jobStatuses,
} from "@/components/admin/ui";

export default function Page() {
  const { user, loading } = useAdminData([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const debouncedSearch = useDebouncedValue(search, 300);
  const list = usePagedList<any>("/admin/attempts", { search: debouncedSearch, status });
  const refresh = list.refresh;
  const action = useAction(refresh);
  const [reportId, setReportId] = useState<string | null>(null);

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-primary-700">
              Recruitment Management
            </p>
            <h1 className="text-3xl font-bold text-slate-900">Grading</h1>
          </div>
          <button
            type="button"
            className={secondary}
            onClick={() => void refresh()}
          >
            ↻ Refresh
          </button>
        </div>
        <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[1fr_220px]">
          <input
            aria-label="Search attempts"
            className={input}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate name, email or exam title..."
          />
          <select
            aria-label="Filter by review status"
            className={input}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="ALL">All submitted exams</option>
            <option value="SUBMITTED">Awaiting review</option>
            <option value="REVIEWED">Reviewed</option>
          </select>
        </div>
        {list.error && (
          <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{list.error}</p>
        )}
        {list.items.length ? (
          list.items.map((attempt) => (
            <Panel
              key={attempt.id}
              title={`${attempt.user?.name || "Candidate"} — ${attempt.exam?.title || "Exam"}`}
              subtitle={`Current score: ${attempt.score ?? "Pending"}`}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <ViolationBadge attempt={attempt} onOpen={() => setReportId(attempt.id)} />
                  <Status value={attempt.status} />
                </div>
              }
            >
              {(attempt.answers || []).map((answer: any) => (
                <div
                  key={answer.id}
                  className="space-y-3 border-t border-slate-100 py-5"
                >
                  <h3 className="font-semibold">
                    {answer.question?.prompt} ({answer.question?.marks} marks)
                  </h3>
                  <p className="text-sm text-slate-500">
                    {answer.question?.type === "MCQ"
                      ? `Selected option: ${answer.selectedOption == null ? "None" : answer.selectedOption + 1}`
                      : answer.textAnswer || "No answer"}
                  </p>
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className={label}>
                      Reviewer marks
                      <input
                        id={`mark-${answer.id}`}
                        className={input}
                        type="number"
                        min="0"
                        max={answer.question?.marks}
                        defaultValue={answer.awardedMarks ?? 0}
                      />
                    </label>
                    <label className={label}>
                      Reviewer feedback
                      <textarea
                        id={`feedback-${answer.id}`}
                        className={input}
                        rows={2}
                        defaultValue={answer.feedback || ""}
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    className={secondary}
                    onClick={() => {
                      const marks = document.getElementById(
                        `mark-${answer.id}`,
                      ) as HTMLInputElement | null;
                      const feedback = document.getElementById(
                        `feedback-${answer.id}`,
                      ) as HTMLTextAreaElement | null;
                      void action(
                        () =>
                          patch(`/admin/answers/${answer.id}`, {
                            awardedMarks: Number(marks?.value),
                            feedback: feedback?.value || "",
                          }),
                        "Score saved",
                      );
                    }}
                  >
                    Save Review
                  </button>
                </div>
              ))}
            </Panel>
          ))
        ) : (
          <Panel title="Exam Grading">
            <Empty>{list.loading ? "Loading exam attempts…" : "No exam attempts match these filters."}</Empty>
          </Panel>
        )}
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
      </div>
      {reportId && <ViolationReportModal attemptId={reportId} onClose={() => setReportId(null)} />}
    </AdminGate>
  );
}
