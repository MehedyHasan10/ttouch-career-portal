"use client";
import { useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { API, post, patch } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import { useAction } from "@/components/admin/useAction";
import AdminGate from "@/components/admin/AdminGate";
import ApplicationsTable from "@/components/admin/ApplicationsTable";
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
  const { data, user, loading, refresh } = useAdminData(["attempts"]);
  const action = useAction(refresh);

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-violet-700">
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
        {(data.attempts || []).length ? (
          (data.attempts || []).map((attempt) => (
            <Panel
              key={attempt.id}
              title={`${attempt.user?.name || "Candidate"} — ${attempt.exam?.title || "Exam"}`}
              subtitle={`Current score: ${attempt.score ?? "Pending"}`}
              action={<Status value={attempt.status} />}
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
            <Empty>No exam attempts to review.</Empty>
          </Panel>
        )}
      </div>
    </AdminGate>
  );
}
